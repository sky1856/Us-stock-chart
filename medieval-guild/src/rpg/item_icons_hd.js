// OO2 — 장비·보물·소모품 고퀄 SVG 아이콘 리뉴얼 팩 (24종)
// 순수 ES module 데이터 카탈로그. DOM/Math.random/외부 참조 없음.
// 다층 그라데이션(아이콘당 3종)과 금속/보석 하이라이트 레이어를 데이터로 정의한다.
// 숫자와 좌표는 테스트 가설이며, 실제 화면 렌더 품질은 별도 검증 대상이다.

export const VERIFICATION_LEVELS = Object.freeze({
  dataDefinition: 'verified-by-unit-tests',
  svgStringGeneration: 'verified-by-unit-tests',
  failClosedValidation: 'verified-by-unit-tests',
  browserRender: 'unverified',
  mainGameIntegration: 'unverified',
  realDevice: 'unverified',
});

export const ICON_CATEGORIES = Object.freeze(['weapon', 'armor', 'accessory', 'potion', 'loot']);
export const EXPECTED_ICON_COUNT = 24;
export const EXPECTED_CATEGORY_COUNTS = Object.freeze({ weapon: 6, armor: 6, accessory: 4, potion: 4, loot: 4 });

const HEX_RE = /^#[0-9a-fA-F]{6}$/;
const ID_RE = /^[a-z][a-z0-9_]{1,40}$/;
const GRADIENT_ID_RE = /^[a-z][a-z0-9_-]{1,60}$/;
// path/points 데이터 허용 문자만: 명령 문자, 숫자, 공백, 점, 쉼표, 하이픈
const PATH_RE = /^[MmLlHhVvCcSsQqTtAaZz0-9\s.,-]+$/;
const POINTS_RE = /^-?\d+(\.\d+)?(,-?\d+(\.\d+)?)(\s+-?\d+(\.\d+)?,-?\d+(\.\d+)?)+$/;
const FORBIDDEN_RE = /(<|>|&|"|')/;
const LAYER_KINDS = Object.freeze(['path', 'polygon', 'circle', 'ellipse', 'rect']);
const ICON_KEYS = Object.freeze(['id', 'nameKo', 'nameEn', 'category', 'viewBox', 'gradients', 'layers']);
const GRADIENT_KEYS = Object.freeze(['id', 'kind', 'x1', 'y1', 'x2', 'y2', 'stops']);
const STOP_KEYS = Object.freeze(['offset', 'color']);
const LAYER_KEYS = Object.freeze(['kind', 'd', 'points', 'cx', 'cy', 'r', 'rx', 'ry', 'x', 'y', 'width', 'height', 'fill', 'stroke', 'strokeWidth', 'opacity', 'highlight', 'rotate']);
const MAX_LAYERS = 24;
const MAX_GRADIENTS = 6;
const MAX_STRING = 400;

function isPlainObject(v) {
  if (v === null || typeof v !== 'object' || Array.isArray(v)) return false;
  const proto = Object.getPrototypeOf(v);
  return proto === Object.prototype || proto === null;
}
function isFiniteNumber(v) { return typeof v === 'number' && Number.isFinite(v); }
function isDenseArray(v) {
  if (!Array.isArray(v)) return false;
  for (let i = 0; i < v.length; i += 1) if (!(i in v)) return false;
  return true;
}
function hasOnlyKeys(obj, allowed) {
  return Object.keys(obj).every((k) => allowed.includes(k));
}
function isSafeText(v, max = 60) {
  return typeof v === 'string' && v.length > 0 && v.length <= max && !FORBIDDEN_RE.test(v);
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

function validateGradient(g, iconId, errors, seenGradientIds) {
  if (!isPlainObject(g)) { errors.push(`${iconId}:gradient:not-plain-object`); return; }
  if (!hasOnlyKeys(g, GRADIENT_KEYS)) errors.push(`${iconId}:gradient:unknown-key`);
  if (typeof g.id !== 'string' || !GRADIENT_ID_RE.test(g.id)) errors.push(`${iconId}:gradient:bad-id`);
  else {
    if (!g.id.startsWith(`${iconId}-`)) errors.push(`${iconId}:gradient:id-not-namespaced`);
    if (seenGradientIds.has(g.id)) errors.push(`${iconId}:gradient:duplicate-id`);
    seenGradientIds.add(g.id);
  }
  if (g.kind !== 'linear') errors.push(`${iconId}:gradient:bad-kind`);
  for (const k of ['x1', 'y1', 'x2', 'y2']) {
    if (!isFiniteNumber(g[k]) || g[k] < 0 || g[k] > 1) errors.push(`${iconId}:gradient:bad-${k}`);
  }
  if (!isDenseArray(g.stops) || g.stops.length < 2 || g.stops.length > 5) {
    errors.push(`${iconId}:gradient:bad-stops`); return;
  }
  let prev = -1;
  for (const s of g.stops) {
    if (!isPlainObject(s) || !hasOnlyKeys(s, STOP_KEYS)) { errors.push(`${iconId}:gradient:stop-not-plain-object`); continue; }
    if (!isFiniteNumber(s.offset) || s.offset < 0 || s.offset > 1 || s.offset <= prev) errors.push(`${iconId}:gradient:stop-offset`);
    else prev = s.offset;
    if (typeof s.color !== 'string' || !HEX_RE.test(s.color)) errors.push(`${iconId}:gradient:stop-color`);
  }
}

function validateLayer(layer, iconId, errors, gradientIds) {
  if (!isPlainObject(layer)) { errors.push(`${iconId}:layer:not-plain-object`); return; }
  if (!hasOnlyKeys(layer, LAYER_KEYS)) errors.push(`${iconId}:layer:unknown-key`);
  if (!LAYER_KINDS.includes(layer.kind)) { errors.push(`${iconId}:layer:bad-kind`); return; }
  if (layer.kind === 'path') {
    if (typeof layer.d !== 'string' || layer.d.length === 0 || layer.d.length > MAX_STRING || !PATH_RE.test(layer.d)) {
      errors.push(`${iconId}:layer:bad-path-data`);
    }
  } else if (layer.kind === 'polygon') {
    if (typeof layer.points !== 'string' || layer.points.length > MAX_STRING || !POINTS_RE.test(layer.points)) {
      errors.push(`${iconId}:layer:bad-points`);
    }
  } else if (layer.kind === 'circle') {
    if (!isFiniteNumber(layer.cx) || !isFiniteNumber(layer.cy) || !isFiniteNumber(layer.r) || layer.r <= 0 || layer.r > 64) {
      errors.push(`${iconId}:layer:bad-circle`);
    }
  } else if (layer.kind === 'ellipse') {
    if (!isFiniteNumber(layer.cx) || !isFiniteNumber(layer.cy) || !isFiniteNumber(layer.rx) || !isFiniteNumber(layer.ry)
      || layer.rx <= 0 || layer.ry <= 0 || layer.rx > 64 || layer.ry > 64) errors.push(`${iconId}:layer:bad-ellipse`);
  } else if (layer.kind === 'rect') {
    if (!isFiniteNumber(layer.x) || !isFiniteNumber(layer.y) || !isFiniteNumber(layer.width) || !isFiniteNumber(layer.height)
      || layer.width <= 0 || layer.height <= 0 || layer.width > 128 || layer.height > 128
      || (layer.rx !== undefined && (!isFiniteNumber(layer.rx) || layer.rx < 0 || layer.rx > 32))) {
      errors.push(`${iconId}:layer:bad-rect`);
    }
  }
  const fill = layer.fill;
  if (fill !== 'none' && !(typeof fill === 'string' && (HEX_RE.test(fill) || gradientIds.has(fill)))) {
    errors.push(`${iconId}:layer:unresolved-fill`);
  }
  if (layer.stroke !== undefined && !(typeof layer.stroke === 'string' && HEX_RE.test(layer.stroke))) {
    errors.push(`${iconId}:layer:bad-stroke`);
  }
  if (layer.strokeWidth !== undefined && (!isFiniteNumber(layer.strokeWidth) || layer.strokeWidth <= 0 || layer.strokeWidth > 16)) {
    errors.push(`${iconId}:layer:bad-stroke-width`);
  }
  if (layer.opacity !== undefined && (!isFiniteNumber(layer.opacity) || layer.opacity < 0 || layer.opacity > 1)) {
    errors.push(`${iconId}:layer:bad-opacity`);
  }
  if (layer.highlight !== undefined && typeof layer.highlight !== 'boolean') errors.push(`${iconId}:layer:bad-highlight`);
  if (layer.rotate !== undefined && (!isFiniteNumber(layer.rotate) || layer.rotate < -180 || layer.rotate > 180)) {
    errors.push(`${iconId}:layer:bad-rotate`);
  }
}

// 카탈로그 전체 검증. 오염 입력은 예외 없이 { ok:false, errors:[...] } 로 거부한다(fail-closed).
export function validateIconCatalog(catalog = ITEM_ICONS_HD) {
  const errors = [];
  if (!isDenseArray(catalog)) return { ok: false, errors: ['catalog:not-dense-array'] };
  if (catalog.length !== EXPECTED_ICON_COUNT) errors.push(`catalog:count:${catalog.length}`);
  const seenIds = new Set();
  const seenGradientIds = new Set();
  const counts = { weapon: 0, armor: 0, accessory: 0, potion: 0, loot: 0 };
  for (let i = 0; i < catalog.length; i += 1) {
    const icon = catalog[i];
    if (!isPlainObject(icon)) { errors.push(`catalog[${i}]:not-plain-object`); continue; }
    if (!hasOnlyKeys(icon, ICON_KEYS)) errors.push(`catalog[${i}]:unknown-key`);
    const idOk = typeof icon.id === 'string' && ID_RE.test(icon.id);
    const label = idOk ? icon.id : `catalog[${i}]`;
    if (!idOk) errors.push(`${label}:bad-id`);
    else {
      if (seenIds.has(icon.id)) errors.push(`${label}:duplicate-id`);
      seenIds.add(icon.id);
    }
    if (!isSafeText(icon.nameKo) || !isSafeText(icon.nameEn)) errors.push(`${label}:bad-name`);
    if (!ICON_CATEGORIES.includes(icon.category)) errors.push(`${label}:bad-category`);
    else counts[icon.category] += 1;
    if (icon.viewBox !== '0 0 64 64') errors.push(`${label}:bad-viewbox`);
    if (!isDenseArray(icon.gradients) || icon.gradients.length < 2 || icon.gradients.length > MAX_GRADIENTS) {
      errors.push(`${label}:bad-gradients`);
    } else {
      for (const g of icon.gradients) validateGradient(g, label, errors, seenGradientIds);
    }
    const gradientIds = new Set(isDenseArray(icon.gradients)
      ? icon.gradients.filter(isPlainObject).map((g) => g.id).filter((v) => typeof v === 'string')
      : []);
    if (!isDenseArray(icon.layers) || icon.layers.length < 3 || icon.layers.length > MAX_LAYERS) {
      errors.push(`${label}:bad-layers`);
    } else {
      for (const layer of icon.layers) validateLayer(layer, label, errors, gradientIds);
      if (!icon.layers.some((l) => isPlainObject(l) && l.highlight === true)) errors.push(`${label}:no-highlight-layer`);
      const usedGradients = new Set(icon.layers.filter(isPlainObject).map((l) => l.fill).filter((f) => gradientIds.has(f)));
      if (usedGradients.size < 2) errors.push(`${label}:fewer-than-2-gradients-used`);
    }
  }
  for (const cat of ICON_CATEGORIES) {
    if (counts[cat] !== EXPECTED_CATEGORY_COUNTS[cat]) errors.push(`catalog:category-count:${cat}:${counts[cat]}`);
  }
  return { ok: errors.length === 0, errors };
}

export function getItemIcon(id) {
  if (typeof id !== 'string' || !ID_RE.test(id)) return null;
  const found = ITEM_ICONS_HD.find((icon) => icon.id === id);
  return found ? deepFreeze(deepCopy(found)) : null;
}

export function listItemIcons(category) {
  if (category === undefined) return { ok: true, errors: [], icons: deepFreeze(deepCopy(ITEM_ICONS_HD)) };
  if (!ICON_CATEGORIES.includes(category)) return { ok: false, errors: ['bad-category'], icons: [] };
  return { ok: true, errors: [], icons: deepFreeze(deepCopy(ITEM_ICONS_HD.filter((i) => i.category === category))) };
}

function escapeXmlText(s) {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&apos;');
}
function num(v) { return String(Math.round(v * 1000) / 1000); }
// size는 0.0001 같은 작은 값도 0으로 반올림되지 않게 유효숫자를 보존한다.
function formatSize(v) { return String(Number(v.toPrecision(12))); }
const ID_PREFIX_RE = /^[a-z][a-z0-9_-]{0,40}$/;
// 같은 아이콘을 한 문서에 인라인으로 여러 번 넣어도 gradient id가 겹치지 않게
// 호출마다 고유 접두사를 붙인다. options.idPrefix를 주면 결정론 출력이 된다.
let svgInstanceCounter = 0;

function layerToSvg(layer, gradientIdMap) {
  const fill = layer.fill === 'none' ? 'none'
    : (HEX_RE.test(layer.fill) ? layer.fill : `url(#${gradientIdMap.get(layer.fill)})`);
  const attrs = [`fill="${fill}"`];
  if (layer.stroke !== undefined) attrs.push(`stroke="${layer.stroke}"`);
  if (layer.strokeWidth !== undefined) attrs.push(`stroke-width="${num(layer.strokeWidth)}"`, 'stroke-linecap="round"', 'stroke-linejoin="round"');
  if (layer.opacity !== undefined) attrs.push(`opacity="${num(layer.opacity)}"`);
  if (layer.rotate !== undefined) attrs.push(`transform="rotate(${num(layer.rotate)} 32 32)"`);
  const a = attrs.join(' ');
  if (layer.kind === 'path') return `<path d="${layer.d}" ${a}/>`;
  if (layer.kind === 'polygon') return `<polygon points="${layer.points}" ${a}/>`;
  if (layer.kind === 'circle') return `<circle cx="${num(layer.cx)}" cy="${num(layer.cy)}" r="${num(layer.r)}" ${a}/>`;
  if (layer.kind === 'ellipse') return `<ellipse cx="${num(layer.cx)}" cy="${num(layer.cy)}" rx="${num(layer.rx)}" ry="${num(layer.ry)}" ${a}/>`;
  return `<rect x="${num(layer.x)}" y="${num(layer.y)}" width="${num(layer.width)}" height="${num(layer.height)}" rx="${num(layer.rx || 0)}" ${a}/>`;
}

// SVG 문자열 생성. 알 수 없는 id/오염 옵션은 fail-closed.
// gradient id는 기본적으로 호출마다 고유 접두사가 붙어 인라인 중복이 없고,
// options.idPrefix를 명시하면 같은 입력에 같은 출력(결정론)이 된다.
export function buildItemIconSvg(id, options = {}) {
  if (!isPlainObject(options)) return { ok: false, errors: ['options:not-plain-object'] };
  if (!hasOnlyKeys(options, ['size', 'title', 'idPrefix'])) return { ok: false, errors: ['options:unknown-key'] };
  const icon = getItemIcon(id);
  if (!icon) return { ok: false, errors: ['unknown-icon-id'] };
  const size = options.size === undefined ? 64 : options.size;
  if (!isFiniteNumber(size) || size <= 0 || size > 512) return { ok: false, errors: ['options:bad-size'] };
  const title = options.title === undefined ? icon.nameKo : options.title;
  if (typeof title !== 'string' || title.length === 0 || title.length > 80) return { ok: false, errors: ['options:bad-title'] };
  if (options.idPrefix !== undefined
    && (typeof options.idPrefix !== 'string' || !ID_PREFIX_RE.test(options.idPrefix))) {
    return { ok: false, errors: ['options:bad-id-prefix'] };
  }
  svgInstanceCounter += 1;
  const prefix = options.idPrefix === undefined ? `oo2i${svgInstanceCounter}` : options.idPrefix;
  const gradientIdMap = new Map(icon.gradients.map((g) => [g.id, `${prefix}-${g.id}`]));
  const defs = icon.gradients.map((g) => {
    const stops = g.stops.map((s) => `<stop offset="${num(s.offset)}" stop-color="${s.color}"/>`).join('');
    return `<linearGradient id="${gradientIdMap.get(g.id)}" x1="${num(g.x1)}" y1="${num(g.y1)}" x2="${num(g.x2)}" y2="${num(g.y2)}">${stops}</linearGradient>`;
  }).join('');
  const body = icon.layers.map((layer) => layerToSvg(layer, gradientIdMap)).join('');
  const svg = `<svg viewBox="${icon.viewBox}" width="${formatSize(size)}" height="${formatSize(size)}" role="img" aria-label="${escapeXmlText(title)}"><title>${escapeXmlText(title)}</title><defs>${defs}</defs>${body}</svg>`;
  return { ok: true, errors: [], svg };
}


export const ITEM_ICONS_HD = deepFreeze(
[
 {
  "id": "longsword",
  "nameKo": "장검",
  "nameEn": "Longsword",
  "category": "weapon",
  "viewBox": "0 0 64 64",
  "gradients": [
   {
    "id": "longsword-g0",
    "kind": "linear",
    "x1": 0,
    "y1": 0,
    "x2": 0,
    "y2": 1,
    "stops": [
     {
      "offset": 0,
      "color": "#f4f7fb"
     },
     {
      "offset": 0.55,
      "color": "#9fb4c8"
     },
     {
      "offset": 1,
      "color": "#4a5a6e"
     }
    ]
   },
   {
    "id": "longsword-g1",
    "kind": "linear",
    "x1": 0,
    "y1": 0,
    "x2": 0,
    "y2": 1,
    "stops": [
     {
      "offset": 0,
      "color": "#ffe9a8"
     },
     {
      "offset": 0.55,
      "color": "#c9962e"
     },
     {
      "offset": 1,
      "color": "#6e4a12"
     }
    ]
   },
   {
    "id": "longsword-g2",
    "kind": "linear",
    "x1": 0,
    "y1": 0,
    "x2": 0,
    "y2": 1,
    "stops": [
     {
      "offset": 0,
      "color": "#8a5a34"
     },
     {
      "offset": 0.55,
      "color": "#5a3a20"
     },
     {
      "offset": 1,
      "color": "#2e1c0e"
     }
    ]
   }
  ],
  "layers": [
   {
    "kind": "polygon",
    "points": "32,4 36,10 34,38 30,38 28,10",
    "fill": "longsword-g0"
   },
   {
    "kind": "path",
    "d": "M32 6 L32 36",
    "fill": "#ffffff",
    "stroke": "#ffffff",
    "strokeWidth": 1.4,
    "opacity": 0.75,
    "highlight": true
   },
   {
    "kind": "rect",
    "x": 20.0,
    "y": 38.0,
    "width": 24.0,
    "height": 5.0,
    "rx": 2.0,
    "fill": "longsword-g1"
   },
   {
    "kind": "rect",
    "x": 29.5,
    "y": 43.0,
    "width": 5.0,
    "height": 10.0,
    "rx": 2.0,
    "fill": "longsword-g2"
   },
   {
    "kind": "circle",
    "cx": 32.0,
    "cy": 57.0,
    "r": 4.0,
    "fill": "longsword-g1",
    "highlight": true
   },
   {
    "kind": "circle",
    "cx": 32.0,
    "cy": 57.0,
    "r": 1.6,
    "fill": "#fff3c4",
    "highlight": true
   }
  ]
 },
 {
  "id": "war_axe",
  "nameKo": "전투도끼",
  "nameEn": "War Axe",
  "category": "weapon",
  "viewBox": "0 0 64 64",
  "gradients": [
   {
    "id": "war_axe-g0",
    "kind": "linear",
    "x1": 0,
    "y1": 0,
    "x2": 0,
    "y2": 1,
    "stops": [
     {
      "offset": 0,
      "color": "#eef3f8"
     },
     {
      "offset": 0.55,
      "color": "#8fa6bc"
     },
     {
      "offset": 1,
      "color": "#3e4f63"
     }
    ]
   },
   {
    "id": "war_axe-g1",
    "kind": "linear",
    "x1": 0,
    "y1": 0,
    "x2": 0,
    "y2": 1,
    "stops": [
     {
      "offset": 0,
      "color": "#ffd98a"
     },
     {
      "offset": 0.55,
      "color": "#b97e22"
     },
     {
      "offset": 1,
      "color": "#5f3d0e"
     }
    ]
   },
   {
    "id": "war_axe-g2",
    "kind": "linear",
    "x1": 0,
    "y1": 0,
    "x2": 0,
    "y2": 1,
    "stops": [
     {
      "offset": 0,
      "color": "#9a6a3c"
     },
     {
      "offset": 0.55,
      "color": "#654321"
     },
     {
      "offset": 1,
      "color": "#33200f"
     }
    ]
   }
  ],
  "layers": [
   {
    "kind": "rect",
    "x": 29.0,
    "y": 14.0,
    "width": 6.0,
    "height": 44.0,
    "rx": 3.0,
    "fill": "war_axe-g2"
   },
   {
    "kind": "path",
    "d": "M32 8 C46 6 54 14 53 26 C46 21 39 21 32 24 Z",
    "fill": "war_axe-g0"
   },
   {
    "kind": "path",
    "d": "M32 8 C20 6 13 13 14 24 C20 20 26 20 32 23 Z",
    "fill": "war_axe-g0"
   },
   {
    "kind": "path",
    "d": "M50 12 C53 16 54 20 53 25",
    "fill": "#ffffff",
    "stroke": "#ffffff",
    "strokeWidth": 1.6,
    "opacity": 0.8,
    "highlight": true
   },
   {
    "kind": "circle",
    "cx": 32.0,
    "cy": 16.0,
    "r": 4.5,
    "fill": "war_axe-g1",
    "highlight": true
   },
   {
    "kind": "rect",
    "x": 27.0,
    "y": 52.0,
    "width": 10.0,
    "height": 5.0,
    "rx": 2.0,
    "fill": "war_axe-g1"
   }
  ]
 },
 {
  "id": "dagger",
  "nameKo": "단검",
  "nameEn": "Dagger",
  "category": "weapon",
  "viewBox": "0 0 64 64",
  "gradients": [
   {
    "id": "dagger-g0",
    "kind": "linear",
    "x1": 0,
    "y1": 0,
    "x2": 0,
    "y2": 1,
    "stops": [
     {
      "offset": 0,
      "color": "#ffffff"
     },
     {
      "offset": 0.55,
      "color": "#b8c9da"
     },
     {
      "offset": 1,
      "color": "#55687c"
     }
    ]
   },
   {
    "id": "dagger-g1",
    "kind": "linear",
    "x1": 0,
    "y1": 0,
    "x2": 0,
    "y2": 1,
    "stops": [
     {
      "offset": 0,
      "color": "#7ee0c2"
     },
     {
      "offset": 0.55,
      "color": "#1f9d7a"
     },
     {
      "offset": 1,
      "color": "#0b4a38"
     }
    ]
   },
   {
    "id": "dagger-g2",
    "kind": "linear",
    "x1": 0,
    "y1": 0,
    "x2": 0,
    "y2": 1,
    "stops": [
     {
      "offset": 0,
      "color": "#3a3f4a"
     },
     {
      "offset": 0.55,
      "color": "#22262f"
     },
     {
      "offset": 1,
      "color": "#0e1015"
     }
    ]
   }
  ],
  "layers": [
   {
    "kind": "polygon",
    "points": "44,4 48,6 30,38 25,34",
    "fill": "dagger-g0"
   },
   {
    "kind": "path",
    "d": "M43 8 L29 34",
    "fill": "#ffffff",
    "stroke": "#ffffff",
    "strokeWidth": 1.4,
    "opacity": 0.85,
    "highlight": true
   },
   {
    "kind": "rect",
    "x": 18.0,
    "y": 34.0,
    "width": 16.0,
    "height": 5.0,
    "rx": 2.0,
    "fill": "dagger-g1",
    "rotate": -38
   },
   {
    "kind": "rect",
    "x": 13.0,
    "y": 42.0,
    "width": 6.0,
    "height": 13.0,
    "rx": 3.0,
    "fill": "dagger-g2",
    "rotate": -38
   },
   {
    "kind": "circle",
    "cx": 13.0,
    "cy": 57.0,
    "r": 4.0,
    "fill": "dagger-g1",
    "highlight": true
   }
  ]
 },
 {
  "id": "bow",
  "nameKo": "장궁",
  "nameEn": "Longbow",
  "category": "weapon",
  "viewBox": "0 0 64 64",
  "gradients": [
   {
    "id": "bow-g0",
    "kind": "linear",
    "x1": 0,
    "y1": 0,
    "x2": 0,
    "y2": 1,
    "stops": [
     {
      "offset": 0,
      "color": "#c98d4e"
     },
     {
      "offset": 0.55,
      "color": "#8a5a28"
     },
     {
      "offset": 1,
      "color": "#4a2c10"
     }
    ]
   },
   {
    "id": "bow-g1",
    "kind": "linear",
    "x1": 0,
    "y1": 0,
    "x2": 0,
    "y2": 1,
    "stops": [
     {
      "offset": 0,
      "color": "#ffe9a8"
     },
     {
      "offset": 0.55,
      "color": "#c9962e"
     },
     {
      "offset": 1,
      "color": "#6e4a12"
     }
    ]
   },
   {
    "id": "bow-g2",
    "kind": "linear",
    "x1": 0,
    "y1": 0,
    "x2": 0,
    "y2": 1,
    "stops": [
     {
      "offset": 0,
      "color": "#e8eef4"
     },
     {
      "offset": 0.55,
      "color": "#aebfd0"
     },
     {
      "offset": 1,
      "color": "#5c6e82"
     }
    ]
   }
  ],
  "layers": [
   {
    "kind": "path",
    "d": "M22 4 C44 18 44 46 22 60",
    "fill": "none",
    "stroke": "#8a5a28",
    "strokeWidth": 5
   },
   {
    "kind": "path",
    "d": "M22 4 L22 60",
    "fill": "#e8eef4",
    "stroke": "#e8eef4",
    "strokeWidth": 1.2,
    "opacity": 0.9
   },
   {
    "kind": "path",
    "d": "M14 32 L50 32",
    "fill": "bow-g2",
    "stroke": "#aebfd0",
    "strokeWidth": 2.4
   },
   {
    "kind": "polygon",
    "points": "50,32 40,27 42,32 40,37",
    "fill": "bow-g2"
   },
   {
    "kind": "polygon",
    "points": "14,32 20,27 20,37",
    "fill": "#c0392b"
   },
   {
    "kind": "circle",
    "cx": 31.0,
    "cy": 32.0,
    "r": 3.0,
    "fill": "bow-g1",
    "highlight": true
   }
  ]
 },
 {
  "id": "staff",
  "nameKo": "마법 지팡이",
  "nameEn": "Arcane Staff",
  "category": "weapon",
  "viewBox": "0 0 64 64",
  "gradients": [
   {
    "id": "staff-g0",
    "kind": "linear",
    "x1": 0,
    "y1": 0,
    "x2": 0,
    "y2": 1,
    "stops": [
     {
      "offset": 0,
      "color": "#b79aff"
     },
     {
      "offset": 0.55,
      "color": "#6a3df0"
     },
     {
      "offset": 1,
      "color": "#2c1470"
     }
    ]
   },
   {
    "id": "staff-g1",
    "kind": "linear",
    "x1": 0,
    "y1": 0,
    "x2": 0,
    "y2": 1,
    "stops": [
     {
      "offset": 0,
      "color": "#9a6a3c"
     },
     {
      "offset": 0.55,
      "color": "#654321"
     },
     {
      "offset": 1,
      "color": "#33200f"
     }
    ]
   },
   {
    "id": "staff-g2",
    "kind": "linear",
    "x1": 0,
    "y1": 0,
    "x2": 0,
    "y2": 1,
    "stops": [
     {
      "offset": 0,
      "color": "#ffe9a8"
     },
     {
      "offset": 0.55,
      "color": "#c9962e"
     },
     {
      "offset": 1,
      "color": "#6e4a12"
     }
    ]
   }
  ],
  "layers": [
   {
    "kind": "rect",
    "x": 29.5,
    "y": 22.0,
    "width": 5.0,
    "height": 38.0,
    "rx": 2.5,
    "fill": "staff-g1"
   },
   {
    "kind": "circle",
    "cx": 32.0,
    "cy": 14.0,
    "r": 10.0,
    "fill": "staff-g0"
   },
   {
    "kind": "circle",
    "cx": 28.0,
    "cy": 10.0,
    "r": 3.4,
    "fill": "#ffffff",
    "opacity": 0.85,
    "highlight": true
   },
   {
    "kind": "path",
    "d": "M20 24 C24 18 40 18 44 24",
    "fill": "none",
    "stroke": "#c9962e",
    "strokeWidth": 3
   },
   {
    "kind": "polygon",
    "points": "32,26 35,31 32,36 29,31",
    "fill": "staff-g2",
    "highlight": true
   },
   {
    "kind": "rect",
    "x": 26.0,
    "y": 54.0,
    "width": 12.0,
    "height": 4.0,
    "rx": 2.0,
    "fill": "staff-g2"
   }
  ]
 },
 {
  "id": "mace",
  "nameKo": "철퇴",
  "nameEn": "Mace",
  "category": "weapon",
  "viewBox": "0 0 64 64",
  "gradients": [
   {
    "id": "mace-g0",
    "kind": "linear",
    "x1": 0,
    "y1": 0,
    "x2": 0,
    "y2": 1,
    "stops": [
     {
      "offset": 0,
      "color": "#e8eef4"
     },
     {
      "offset": 0.55,
      "color": "#93a7bc"
     },
     {
      "offset": 1,
      "color": "#45566b"
     }
    ]
   },
   {
    "id": "mace-g1",
    "kind": "linear",
    "x1": 0,
    "y1": 0,
    "x2": 0,
    "y2": 1,
    "stops": [
     {
      "offset": 0,
      "color": "#ffd98a"
     },
     {
      "offset": 0.55,
      "color": "#b97e22"
     },
     {
      "offset": 1,
      "color": "#5f3d0e"
     }
    ]
   },
   {
    "id": "mace-g2",
    "kind": "linear",
    "x1": 0,
    "y1": 0,
    "x2": 0,
    "y2": 1,
    "stops": [
     {
      "offset": 0,
      "color": "#8a5a34"
     },
     {
      "offset": 0.55,
      "color": "#5a3a20"
     },
     {
      "offset": 1,
      "color": "#2e1c0e"
     }
    ]
   }
  ],
  "layers": [
   {
    "kind": "rect",
    "x": 29.5,
    "y": 30.0,
    "width": 5.0,
    "height": 28.0,
    "rx": 2.5,
    "fill": "mace-g2"
   },
   {
    "kind": "circle",
    "cx": 32.0,
    "cy": 19.0,
    "r": 12.0,
    "fill": "mace-g0"
   },
   {
    "kind": "polygon",
    "points": "32,2 36,10 28,10",
    "fill": "mace-g0"
   },
   {
    "kind": "polygon",
    "points": "14,19 22,15 22,23",
    "fill": "mace-g0"
   },
   {
    "kind": "polygon",
    "points": "50,19 42,15 42,23",
    "fill": "mace-g0"
   },
   {
    "kind": "circle",
    "cx": 27.0,
    "cy": 14.0,
    "r": 3.2,
    "fill": "#ffffff",
    "opacity": 0.85,
    "highlight": true
   },
   {
    "kind": "rect",
    "x": 24.0,
    "y": 30.0,
    "width": 16.0,
    "height": 5.0,
    "rx": 2.0,
    "fill": "mace-g1"
   },
   {
    "kind": "circle",
    "cx": 32.0,
    "cy": 60.0,
    "r": 3.6,
    "fill": "mace-g1",
    "highlight": true
   }
  ]
 },
 {
  "id": "helm",
  "nameKo": "투구",
  "nameEn": "Helm",
  "category": "armor",
  "viewBox": "0 0 64 64",
  "gradients": [
   {
    "id": "helm-g0",
    "kind": "linear",
    "x1": 0,
    "y1": 0,
    "x2": 0,
    "y2": 1,
    "stops": [
     {
      "offset": 0,
      "color": "#eef3f8"
     },
     {
      "offset": 0.55,
      "color": "#8fa6bc"
     },
     {
      "offset": 1,
      "color": "#3e4f63"
     }
    ]
   },
   {
    "id": "helm-g1",
    "kind": "linear",
    "x1": 0,
    "y1": 0,
    "x2": 0,
    "y2": 1,
    "stops": [
     {
      "offset": 0,
      "color": "#ffd98a"
     },
     {
      "offset": 0.55,
      "color": "#b97e22"
     },
     {
      "offset": 1,
      "color": "#5f3d0e"
     }
    ]
   },
   {
    "id": "helm-g2",
    "kind": "linear",
    "x1": 0,
    "y1": 0,
    "x2": 0,
    "y2": 1,
    "stops": [
     {
      "offset": 0,
      "color": "#5a1f24"
     },
     {
      "offset": 0.55,
      "color": "#8a2b32"
     },
     {
      "offset": 1,
      "color": "#2e0d10"
     }
    ]
   }
  ],
  "layers": [
   {
    "kind": "path",
    "d": "M14 52 L14 30 C14 14 22 6 32 6 C42 6 50 14 50 30 L50 52 L40 52 L40 34 L24 34 L24 52 Z",
    "fill": "helm-g0"
   },
   {
    "kind": "rect",
    "x": 24.0,
    "y": 28.0,
    "width": 16.0,
    "height": 4.0,
    "rx": 2.0,
    "fill": "#14181f"
   },
   {
    "kind": "path",
    "d": "M32 6 C36 14 36 22 32 28 C28 22 28 14 32 6 Z",
    "fill": "helm-g2"
   },
   {
    "kind": "path",
    "d": "M20 16 C23 11 27 8 31 7",
    "fill": "#ffffff",
    "stroke": "#ffffff",
    "strokeWidth": 2,
    "opacity": 0.8,
    "highlight": true
   },
   {
    "kind": "rect",
    "x": 13.0,
    "y": 50.0,
    "width": 38.0,
    "height": 5.0,
    "rx": 2.0,
    "fill": "helm-g1"
   },
   {
    "kind": "circle",
    "cx": 32.0,
    "cy": 44.0,
    "r": 3.0,
    "fill": "helm-g1",
    "highlight": true
   }
  ]
 },
 {
  "id": "cuirass",
  "nameKo": "흉갑",
  "nameEn": "Cuirass",
  "category": "armor",
  "viewBox": "0 0 64 64",
  "gradients": [
   {
    "id": "cuirass-g0",
    "kind": "linear",
    "x1": 0,
    "y1": 0,
    "x2": 0,
    "y2": 1,
    "stops": [
     {
      "offset": 0,
      "color": "#dfe8f2"
     },
     {
      "offset": 0.55,
      "color": "#7e95ad"
     },
     {
      "offset": 1,
      "color": "#36475c"
     }
    ]
   },
   {
    "id": "cuirass-g1",
    "kind": "linear",
    "x1": 0,
    "y1": 0,
    "x2": 0,
    "y2": 1,
    "stops": [
     {
      "offset": 0,
      "color": "#ffd98a"
     },
     {
      "offset": 0.55,
      "color": "#b97e22"
     },
     {
      "offset": 1,
      "color": "#5f3d0e"
     }
    ]
   },
   {
    "id": "cuirass-g2",
    "kind": "linear",
    "x1": 0,
    "y1": 0,
    "x2": 0,
    "y2": 1,
    "stops": [
     {
      "offset": 0,
      "color": "#7a2b32"
     },
     {
      "offset": 0.55,
      "color": "#4a161c"
     },
     {
      "offset": 1,
      "color": "#220a0d"
     }
    ]
   }
  ],
  "layers": [
   {
    "kind": "path",
    "d": "M18 10 L26 6 C28 12 36 12 38 6 L46 10 L50 26 L44 30 L44 56 L20 56 L20 30 L14 26 Z",
    "fill": "cuirass-g0"
   },
   {
    "kind": "path",
    "d": "M32 14 L32 52",
    "fill": "none",
    "stroke": "#36475c",
    "strokeWidth": 2
   },
   {
    "kind": "path",
    "d": "M21 18 C25 15 29 15 31 18",
    "fill": "#ffffff",
    "stroke": "#ffffff",
    "strokeWidth": 2,
    "opacity": 0.75,
    "highlight": true
   },
   {
    "kind": "polygon",
    "points": "32,24 37,31 32,38 27,31",
    "fill": "cuirass-g1",
    "highlight": true
   },
   {
    "kind": "rect",
    "x": 20.0,
    "y": 48.0,
    "width": 24.0,
    "height": 5.0,
    "rx": 2.0,
    "fill": "cuirass-g2"
   },
   {
    "kind": "circle",
    "cx": 32.0,
    "cy": 31.0,
    "r": 2.0,
    "fill": "#fff3c4",
    "highlight": true
   }
  ]
 },
 {
  "id": "shield",
  "nameKo": "방패",
  "nameEn": "Shield",
  "category": "armor",
  "viewBox": "0 0 64 64",
  "gradients": [
   {
    "id": "shield-g0",
    "kind": "linear",
    "x1": 0,
    "y1": 0,
    "x2": 0,
    "y2": 1,
    "stops": [
     {
      "offset": 0,
      "color": "#aebfd0"
     },
     {
      "offset": 0.55,
      "color": "#5c748e"
     },
     {
      "offset": 1,
      "color": "#27384c"
     }
    ]
   },
   {
    "id": "shield-g1",
    "kind": "linear",
    "x1": 0,
    "y1": 0,
    "x2": 0,
    "y2": 1,
    "stops": [
     {
      "offset": 0,
      "color": "#ffe9a8"
     },
     {
      "offset": 0.55,
      "color": "#c9962e"
     },
     {
      "offset": 1,
      "color": "#6e4a12"
     }
    ]
   },
   {
    "id": "shield-g2",
    "kind": "linear",
    "x1": 0,
    "y1": 0,
    "x2": 0,
    "y2": 1,
    "stops": [
     {
      "offset": 0,
      "color": "#8a2b32"
     },
     {
      "offset": 0.55,
      "color": "#5a1a20"
     },
     {
      "offset": 1,
      "color": "#2a0d10"
     }
    ]
   }
  ],
  "layers": [
   {
    "kind": "path",
    "d": "M32 4 L52 10 L52 30 C52 46 43 55 32 60 C21 55 12 46 12 30 L12 10 Z",
    "fill": "shield-g1"
   },
   {
    "kind": "path",
    "d": "M32 9 L47 14 L47 30 C47 43 40 50 32 54 C24 50 17 43 17 30 L17 14 Z",
    "fill": "shield-g2"
   },
   {
    "kind": "path",
    "d": "M32 9 L47 14 L47 30 C47 43 40 50 32 54 Z",
    "fill": "shield-g0",
    "opacity": 0.55
   },
   {
    "kind": "polygon",
    "points": "32,18 36,28 46,28 38,34 41,44 32,38 23,44 26,34 18,28 28,28",
    "fill": "shield-g1",
    "highlight": true
   },
   {
    "kind": "path",
    "d": "M20 16 C24 13 28 12 31 12",
    "fill": "#ffffff",
    "stroke": "#ffffff",
    "strokeWidth": 2,
    "opacity": 0.8,
    "highlight": true
   }
  ]
 },
 {
  "id": "gauntlets",
  "nameKo": "건틀릿",
  "nameEn": "Gauntlets",
  "category": "armor",
  "viewBox": "0 0 64 64",
  "gradients": [
   {
    "id": "gauntlets-g0",
    "kind": "linear",
    "x1": 0,
    "y1": 0,
    "x2": 0,
    "y2": 1,
    "stops": [
     {
      "offset": 0,
      "color": "#e8eef4"
     },
     {
      "offset": 0.55,
      "color": "#93a7bc"
     },
     {
      "offset": 1,
      "color": "#45566b"
     }
    ]
   },
   {
    "id": "gauntlets-g1",
    "kind": "linear",
    "x1": 0,
    "y1": 0,
    "x2": 0,
    "y2": 1,
    "stops": [
     {
      "offset": 0,
      "color": "#ffd98a"
     },
     {
      "offset": 0.55,
      "color": "#b97e22"
     },
     {
      "offset": 1,
      "color": "#5f3d0e"
     }
    ]
   },
   {
    "id": "gauntlets-g2",
    "kind": "linear",
    "x1": 0,
    "y1": 0,
    "x2": 0,
    "y2": 1,
    "stops": [
     {
      "offset": 0,
      "color": "#4a3421"
     },
     {
      "offset": 0.55,
      "color": "#2e1f12"
     },
     {
      "offset": 1,
      "color": "#150d06"
     }
    ]
   }
  ],
  "layers": [
   {
    "kind": "path",
    "d": "M22 60 L22 30 L18 30 L18 16 C18 11 23 9 25 13 L25 8 C25 4 31 4 31 8 L31 6 C31 2 37 2 37 6 L37 10 C37 6 43 6 43 11 L43 34 L48 28 C51 25 55 29 52 33 L44 44 L44 60 Z",
    "fill": "gauntlets-g0"
   },
   {
    "kind": "rect",
    "x": 21.0,
    "y": 48.0,
    "width": 24.0,
    "height": 5.0,
    "rx": 2.0,
    "fill": "gauntlets-g1"
   },
   {
    "kind": "rect",
    "x": 21.0,
    "y": 54.0,
    "width": 24.0,
    "height": 6.0,
    "rx": 2.0,
    "fill": "gauntlets-g2"
   },
   {
    "kind": "path",
    "d": "M25 14 L25 42",
    "fill": "#ffffff",
    "stroke": "#ffffff",
    "strokeWidth": 1.8,
    "opacity": 0.7,
    "highlight": true
   },
   {
    "kind": "circle",
    "cx": 33.0,
    "cy": 44.0,
    "r": 2.6,
    "fill": "gauntlets-g1",
    "highlight": true
   }
  ]
 },
 {
  "id": "boots",
  "nameKo": "전투화",
  "nameEn": "War Boots",
  "category": "armor",
  "viewBox": "0 0 64 64",
  "gradients": [
   {
    "id": "boots-g0",
    "kind": "linear",
    "x1": 0,
    "y1": 0,
    "x2": 0,
    "y2": 1,
    "stops": [
     {
      "offset": 0,
      "color": "#8a5a34"
     },
     {
      "offset": 0.55,
      "color": "#5a3a20"
     },
     {
      "offset": 1,
      "color": "#2e1c0e"
     }
    ]
   },
   {
    "id": "boots-g1",
    "kind": "linear",
    "x1": 0,
    "y1": 0,
    "x2": 0,
    "y2": 1,
    "stops": [
     {
      "offset": 0,
      "color": "#dfe8f2"
     },
     {
      "offset": 0.55,
      "color": "#7e95ad"
     },
     {
      "offset": 1,
      "color": "#36475c"
     }
    ]
   },
   {
    "id": "boots-g2",
    "kind": "linear",
    "x1": 0,
    "y1": 0,
    "x2": 0,
    "y2": 1,
    "stops": [
     {
      "offset": 0,
      "color": "#ffd98a"
     },
     {
      "offset": 0.55,
      "color": "#b97e22"
     },
     {
      "offset": 1,
      "color": "#5f3d0e"
     }
    ]
   }
  ],
  "layers": [
   {
    "kind": "path",
    "d": "M16 6 L30 6 L30 38 L46 46 C50 48 50 56 45 56 L16 56 Z",
    "fill": "boots-g0"
   },
   {
    "kind": "path",
    "d": "M16 6 L30 6 L30 20 L16 20 Z",
    "fill": "boots-g1"
   },
   {
    "kind": "rect",
    "x": 14.0,
    "y": 54.0,
    "width": 34.0,
    "height": 6.0,
    "rx": 2.0,
    "fill": "#1c130a"
   },
   {
    "kind": "rect",
    "x": 15.0,
    "y": 24.0,
    "width": 16.0,
    "height": 4.0,
    "rx": 2.0,
    "fill": "boots-g2"
   },
   {
    "kind": "rect",
    "x": 15.0,
    "y": 34.0,
    "width": 16.0,
    "height": 4.0,
    "rx": 2.0,
    "fill": "boots-g2"
   },
   {
    "kind": "path",
    "d": "M20 10 L20 50",
    "fill": "#ffffff",
    "stroke": "#ffffff",
    "strokeWidth": 1.8,
    "opacity": 0.55,
    "highlight": true
   },
   {
    "kind": "circle",
    "cx": 38.0,
    "cy": 50.0,
    "r": 2.4,
    "fill": "boots-g2",
    "highlight": true
   }
  ]
 },
 {
  "id": "pauldrons",
  "nameKo": "견갑",
  "nameEn": "Pauldrons",
  "category": "armor",
  "viewBox": "0 0 64 64",
  "gradients": [
   {
    "id": "pauldrons-g0",
    "kind": "linear",
    "x1": 0,
    "y1": 0,
    "x2": 0,
    "y2": 1,
    "stops": [
     {
      "offset": 0,
      "color": "#eef3f8"
     },
     {
      "offset": 0.55,
      "color": "#8fa6bc"
     },
     {
      "offset": 1,
      "color": "#3e4f63"
     }
    ]
   },
   {
    "id": "pauldrons-g1",
    "kind": "linear",
    "x1": 0,
    "y1": 0,
    "x2": 0,
    "y2": 1,
    "stops": [
     {
      "offset": 0,
      "color": "#ffd98a"
     },
     {
      "offset": 0.55,
      "color": "#b97e22"
     },
     {
      "offset": 1,
      "color": "#5f3d0e"
     }
    ]
   },
   {
    "id": "pauldrons-g2",
    "kind": "linear",
    "x1": 0,
    "y1": 0,
    "x2": 0,
    "y2": 1,
    "stops": [
     {
      "offset": 0,
      "color": "#5a1f24"
     },
     {
      "offset": 0.55,
      "color": "#8a2b32"
     },
     {
      "offset": 1,
      "color": "#2e0d10"
     }
    ]
   }
  ],
  "layers": [
   {
    "kind": "path",
    "d": "M6 38 C6 20 16 10 30 8 L30 44 C18 44 8 42 6 38 Z",
    "fill": "pauldrons-g0"
   },
   {
    "kind": "path",
    "d": "M58 38 C58 20 48 10 34 8 L34 44 C46 44 56 42 58 38 Z",
    "fill": "pauldrons-g0"
   },
   {
    "kind": "path",
    "d": "M8 34 C16 38 24 39 30 38 L30 46 C19 46 10 43 8 40 Z",
    "fill": "pauldrons-g1"
   },
   {
    "kind": "path",
    "d": "M56 34 C48 38 40 39 34 38 L34 46 C45 46 54 43 56 40 Z",
    "fill": "pauldrons-g1"
   },
   {
    "kind": "path",
    "d": "M14 20 C17 15 21 12 26 11",
    "fill": "#ffffff",
    "stroke": "#ffffff",
    "strokeWidth": 2,
    "opacity": 0.8,
    "highlight": true
   },
   {
    "kind": "circle",
    "cx": 32.0,
    "cy": 26.0,
    "r": 4.0,
    "fill": "pauldrons-g2",
    "highlight": true
   },
   {
    "kind": "circle",
    "cx": 32.0,
    "cy": 26.0,
    "r": 1.6,
    "fill": "#ffb3ba",
    "highlight": true
   }
  ]
 },
 {
  "id": "ring",
  "nameKo": "마법 반지",
  "nameEn": "Magic Ring",
  "category": "accessory",
  "viewBox": "0 0 64 64",
  "gradients": [
   {
    "id": "ring-g0",
    "kind": "linear",
    "x1": 0,
    "y1": 0,
    "x2": 0,
    "y2": 1,
    "stops": [
     {
      "offset": 0,
      "color": "#ffe9a8"
     },
     {
      "offset": 0.55,
      "color": "#c9962e"
     },
     {
      "offset": 1,
      "color": "#6e4a12"
     }
    ]
   },
   {
    "id": "ring-g1",
    "kind": "linear",
    "x1": 0,
    "y1": 0,
    "x2": 0,
    "y2": 1,
    "stops": [
     {
      "offset": 0,
      "color": "#9adfff"
     },
     {
      "offset": 0.55,
      "color": "#2e7fd9"
     },
     {
      "offset": 1,
      "color": "#123a6e"
     }
    ]
   },
   {
    "id": "ring-g2",
    "kind": "linear",
    "x1": 0,
    "y1": 0,
    "x2": 0,
    "y2": 1,
    "stops": [
     {
      "offset": 0,
      "color": "#ffffff"
     },
     {
      "offset": 0.55,
      "color": "#cfe6ff"
     },
     {
      "offset": 1,
      "color": "#7fa8cc"
     }
    ]
   }
  ],
  "layers": [
   {
    "kind": "circle",
    "cx": 32.0,
    "cy": 40.0,
    "r": 17.0,
    "fill": "none",
    "stroke": "#c9962e",
    "strokeWidth": 7
   },
   {
    "kind": "circle",
    "cx": 32.0,
    "cy": 40.0,
    "r": 17.0,
    "fill": "none",
    "stroke": "#ffe9a8",
    "strokeWidth": 2,
    "opacity": 0.8,
    "highlight": true
   },
   {
    "kind": "polygon",
    "points": "32,4 42,14 32,26 22,14",
    "fill": "ring-g1"
   },
   {
    "kind": "polygon",
    "points": "32,4 42,14 32,14",
    "fill": "ring-g2",
    "highlight": true
   },
   {
    "kind": "circle",
    "cx": 28.0,
    "cy": 11.0,
    "r": 2.0,
    "fill": "#ffffff",
    "opacity": 0.9,
    "highlight": true
   }
  ]
 },
 {
  "id": "amulet",
  "nameKo": "부적 목걸이",
  "nameEn": "Amulet",
  "category": "accessory",
  "viewBox": "0 0 64 64",
  "gradients": [
   {
    "id": "amulet-g0",
    "kind": "linear",
    "x1": 0,
    "y1": 0,
    "x2": 0,
    "y2": 1,
    "stops": [
     {
      "offset": 0,
      "color": "#ffd98a"
     },
     {
      "offset": 0.55,
      "color": "#b97e22"
     },
     {
      "offset": 1,
      "color": "#5f3d0e"
     }
    ]
   },
   {
    "id": "amulet-g1",
    "kind": "linear",
    "x1": 0,
    "y1": 0,
    "x2": 0,
    "y2": 1,
    "stops": [
     {
      "offset": 0,
      "color": "#c77dff"
     },
     {
      "offset": 0.55,
      "color": "#7b2ff7"
     },
     {
      "offset": 1,
      "color": "#341060"
     }
    ]
   },
   {
    "id": "amulet-g2",
    "kind": "linear",
    "x1": 0,
    "y1": 0,
    "x2": 0,
    "y2": 1,
    "stops": [
     {
      "offset": 0,
      "color": "#ffffff"
     },
     {
      "offset": 0.55,
      "color": "#e6ccff"
     },
     {
      "offset": 1,
      "color": "#9a6ad9"
     }
    ]
   }
  ],
  "layers": [
   {
    "kind": "path",
    "d": "M14 4 C20 20 44 20 50 4",
    "fill": "none",
    "stroke": "#b97e22",
    "strokeWidth": 3
   },
   {
    "kind": "circle",
    "cx": 32.0,
    "cy": 38.0,
    "r": 15.0,
    "fill": "amulet-g0"
   },
   {
    "kind": "circle",
    "cx": 32.0,
    "cy": 38.0,
    "r": 11.0,
    "fill": "amulet-g1"
   },
   {
    "kind": "polygon",
    "points": "32,29 37,38 32,47 27,38",
    "fill": "amulet-g2",
    "highlight": true
   },
   {
    "kind": "circle",
    "cx": 27.0,
    "cy": 32.0,
    "r": 2.4,
    "fill": "#ffffff",
    "opacity": 0.9,
    "highlight": true
   }
  ]
 },
 {
  "id": "earring",
  "nameKo": "귀걸이",
  "nameEn": "Earring",
  "category": "accessory",
  "viewBox": "0 0 64 64",
  "gradients": [
   {
    "id": "earring-g0",
    "kind": "linear",
    "x1": 0,
    "y1": 0,
    "x2": 0,
    "y2": 1,
    "stops": [
     {
      "offset": 0,
      "color": "#ffe9a8"
     },
     {
      "offset": 0.55,
      "color": "#c9962e"
     },
     {
      "offset": 1,
      "color": "#6e4a12"
     }
    ]
   },
   {
    "id": "earring-g1",
    "kind": "linear",
    "x1": 0,
    "y1": 0,
    "x2": 0,
    "y2": 1,
    "stops": [
     {
      "offset": 0,
      "color": "#7ee0c2"
     },
     {
      "offset": 0.55,
      "color": "#1f9d7a"
     },
     {
      "offset": 1,
      "color": "#0b4a38"
     }
    ]
   },
   {
    "id": "earring-g2",
    "kind": "linear",
    "x1": 0,
    "y1": 0,
    "x2": 0,
    "y2": 1,
    "stops": [
     {
      "offset": 0,
      "color": "#ffffff"
     },
     {
      "offset": 0.55,
      "color": "#c8f5e6"
     },
     {
      "offset": 1,
      "color": "#6abfa5"
     }
    ]
   }
  ],
  "layers": [
   {
    "kind": "circle",
    "cx": 32.0,
    "cy": 10.0,
    "r": 6.0,
    "fill": "none",
    "stroke": "#c9962e",
    "strokeWidth": 3.4
   },
   {
    "kind": "rect",
    "x": 30.5,
    "y": 15.0,
    "width": 3.0,
    "height": 8.0,
    "rx": 1.5,
    "fill": "earring-g0"
   },
   {
    "kind": "path",
    "d": "M32 22 C40 32 42 40 32 54 C22 40 24 32 32 22 Z",
    "fill": "earring-g1"
   },
   {
    "kind": "path",
    "d": "M32 22 C36 30 37 36 32 46 C27 36 28 30 32 22 Z",
    "fill": "earring-g2",
    "opacity": 0.75,
    "highlight": true
   },
   {
    "kind": "circle",
    "cx": 28.0,
    "cy": 36.0,
    "r": 2.2,
    "fill": "#ffffff",
    "opacity": 0.9,
    "highlight": true
   }
  ]
 },
 {
  "id": "circlet",
  "nameKo": "서클릿",
  "nameEn": "Circlet",
  "category": "accessory",
  "viewBox": "0 0 64 64",
  "gradients": [
   {
    "id": "circlet-g0",
    "kind": "linear",
    "x1": 0,
    "y1": 0,
    "x2": 0,
    "y2": 1,
    "stops": [
     {
      "offset": 0,
      "color": "#ffe9a8"
     },
     {
      "offset": 0.55,
      "color": "#c9962e"
     },
     {
      "offset": 1,
      "color": "#6e4a12"
     }
    ]
   },
   {
    "id": "circlet-g1",
    "kind": "linear",
    "x1": 0,
    "y1": 0,
    "x2": 0,
    "y2": 1,
    "stops": [
     {
      "offset": 0,
      "color": "#ff9ab0"
     },
     {
      "offset": 0.55,
      "color": "#d92e5a"
     },
     {
      "offset": 1,
      "color": "#6e1230"
     }
    ]
   },
   {
    "id": "circlet-g2",
    "kind": "linear",
    "x1": 0,
    "y1": 0,
    "x2": 0,
    "y2": 1,
    "stops": [
     {
      "offset": 0,
      "color": "#ffffff"
     },
     {
      "offset": 0.55,
      "color": "#ffd3dd"
     },
     {
      "offset": 1,
      "color": "#cc7f96"
     }
    ]
   }
  ],
  "layers": [
   {
    "kind": "path",
    "d": "M8 26 C18 14 46 14 56 26 L52 36 C42 27 22 27 12 36 Z",
    "fill": "circlet-g0"
   },
   {
    "kind": "polygon",
    "points": "32,22 38,32 32,44 26,32",
    "fill": "circlet-g1"
   },
   {
    "kind": "polygon",
    "points": "32,22 38,32 32,32",
    "fill": "circlet-g2",
    "highlight": true
   },
   {
    "kind": "circle",
    "cx": 16.0,
    "cy": 29.0,
    "r": 2.6,
    "fill": "circlet-g1",
    "highlight": true
   },
   {
    "kind": "circle",
    "cx": 48.0,
    "cy": 29.0,
    "r": 2.6,
    "fill": "circlet-g1",
    "highlight": true
   },
   {
    "kind": "path",
    "d": "M14 24 C22 17 42 17 50 24",
    "fill": "#ffffff",
    "stroke": "#ffffff",
    "strokeWidth": 1.8,
    "opacity": 0.8,
    "highlight": true
   }
  ]
 },
 {
  "id": "health_potion",
  "nameKo": "체력 물약",
  "nameEn": "Health Potion",
  "category": "potion",
  "viewBox": "0 0 64 64",
  "gradients": [
   {
    "id": "health_potion-g0",
    "kind": "linear",
    "x1": 0,
    "y1": 0,
    "x2": 0,
    "y2": 1,
    "stops": [
     {
      "offset": 0,
      "color": "#ff9a9a"
     },
     {
      "offset": 0.55,
      "color": "#d92e2e"
     },
     {
      "offset": 1,
      "color": "#6e0f0f"
     }
    ]
   },
   {
    "id": "health_potion-g1",
    "kind": "linear",
    "x1": 0,
    "y1": 0,
    "x2": 0,
    "y2": 1,
    "stops": [
     {
      "offset": 0,
      "color": "#dfe8f2"
     },
     {
      "offset": 0.55,
      "color": "#7e95ad"
     },
     {
      "offset": 1,
      "color": "#36475c"
     }
    ]
   },
   {
    "id": "health_potion-g2",
    "kind": "linear",
    "x1": 0,
    "y1": 0,
    "x2": 0,
    "y2": 1,
    "stops": [
     {
      "offset": 0,
      "color": "#c98d4e"
     },
     {
      "offset": 0.55,
      "color": "#8a5a28"
     },
     {
      "offset": 1,
      "color": "#4a2c10"
     }
    ]
   }
  ],
  "layers": [
   {
    "kind": "rect",
    "x": 27.0,
    "y": 4.0,
    "width": 10.0,
    "height": 8.0,
    "rx": 2.0,
    "fill": "health_potion-g2"
   },
   {
    "kind": "path",
    "d": "M27 12 L37 12 L37 20 C46 25 50 33 50 42 C50 54 42 60 32 60 C22 60 14 54 14 42 C14 33 18 25 27 20 Z",
    "fill": "health_potion-g1",
    "opacity": 0.45
   },
   {
    "kind": "path",
    "d": "M18 40 C24 36 30 42 36 38 C41 35 45 38 47 40 C47 51 41 57 32 57 C23 57 17 51 18 40 Z",
    "fill": "health_potion-g0"
   },
   {
    "kind": "ellipse",
    "cx": 24.0,
    "cy": 34.0,
    "rx": 3.4,
    "ry": 7.0,
    "fill": "#ffffff",
    "opacity": 0.75,
    "highlight": true
   },
   {
    "kind": "circle",
    "cx": 38.0,
    "cy": 48.0,
    "r": 2.4,
    "fill": "#ffc4c4",
    "opacity": 0.9,
    "highlight": true
   },
   {
    "kind": "circle",
    "cx": 29.0,
    "cy": 52.0,
    "r": 1.7,
    "fill": "#ffc4c4",
    "opacity": 0.9,
    "highlight": true
   }
  ]
 },
 {
  "id": "mana_potion",
  "nameKo": "마나 물약",
  "nameEn": "Mana Potion",
  "category": "potion",
  "viewBox": "0 0 64 64",
  "gradients": [
   {
    "id": "mana_potion-g0",
    "kind": "linear",
    "x1": 0,
    "y1": 0,
    "x2": 0,
    "y2": 1,
    "stops": [
     {
      "offset": 0,
      "color": "#9adfff"
     },
     {
      "offset": 0.55,
      "color": "#2e7fd9"
     },
     {
      "offset": 1,
      "color": "#123a6e"
     }
    ]
   },
   {
    "id": "mana_potion-g1",
    "kind": "linear",
    "x1": 0,
    "y1": 0,
    "x2": 0,
    "y2": 1,
    "stops": [
     {
      "offset": 0,
      "color": "#dfe8f2"
     },
     {
      "offset": 0.55,
      "color": "#7e95ad"
     },
     {
      "offset": 1,
      "color": "#36475c"
     }
    ]
   },
   {
    "id": "mana_potion-g2",
    "kind": "linear",
    "x1": 0,
    "y1": 0,
    "x2": 0,
    "y2": 1,
    "stops": [
     {
      "offset": 0,
      "color": "#c98d4e"
     },
     {
      "offset": 0.55,
      "color": "#8a5a28"
     },
     {
      "offset": 1,
      "color": "#4a2c10"
     }
    ]
   }
  ],
  "layers": [
   {
    "kind": "rect",
    "x": 27.0,
    "y": 4.0,
    "width": 10.0,
    "height": 8.0,
    "rx": 2.0,
    "fill": "mana_potion-g2"
   },
   {
    "kind": "polygon",
    "points": "27,12 37,12 48,56 16,56",
    "fill": "mana_potion-g1",
    "opacity": 0.45
   },
   {
    "kind": "polygon",
    "points": "21,38 43,38 48,56 16,56",
    "fill": "mana_potion-g0"
   },
   {
    "kind": "path",
    "d": "M25 22 L21 48",
    "fill": "#ffffff",
    "stroke": "#ffffff",
    "strokeWidth": 2.4,
    "opacity": 0.75,
    "highlight": true
   },
   {
    "kind": "circle",
    "cx": 36.0,
    "cy": 47.0,
    "r": 2.4,
    "fill": "#c8ecff",
    "opacity": 0.95,
    "highlight": true
   },
   {
    "kind": "circle",
    "cx": 29.0,
    "cy": 52.0,
    "r": 1.6,
    "fill": "#c8ecff",
    "opacity": 0.95,
    "highlight": true
   }
  ]
 },
 {
  "id": "elixir",
  "nameKo": "엘릭서",
  "nameEn": "Elixir",
  "category": "potion",
  "viewBox": "0 0 64 64",
  "gradients": [
   {
    "id": "elixir-g0",
    "kind": "linear",
    "x1": 0,
    "y1": 0,
    "x2": 0,
    "y2": 1,
    "stops": [
     {
      "offset": 0,
      "color": "#ffe9a8"
     },
     {
      "offset": 0.55,
      "color": "#e0a81e"
     },
     {
      "offset": 1,
      "color": "#7a5410"
     }
    ]
   },
   {
    "id": "elixir-g1",
    "kind": "linear",
    "x1": 0,
    "y1": 0,
    "x2": 0,
    "y2": 1,
    "stops": [
     {
      "offset": 0,
      "color": "#fff6d8"
     },
     {
      "offset": 0.55,
      "color": "#f0d488"
     },
     {
      "offset": 1,
      "color": "#a87e2e"
     }
    ]
   },
   {
    "id": "elixir-g2",
    "kind": "linear",
    "x1": 0,
    "y1": 0,
    "x2": 0,
    "y2": 1,
    "stops": [
     {
      "offset": 0,
      "color": "#5a3a8a"
     },
     {
      "offset": 0.55,
      "color": "#341e5c"
     },
     {
      "offset": 1,
      "color": "#180c2e"
     }
    ]
   }
  ],
  "layers": [
   {
    "kind": "rect",
    "x": 26.0,
    "y": 3.0,
    "width": 12.0,
    "height": 7.0,
    "rx": 2.0,
    "fill": "elixir-g2"
   },
   {
    "kind": "path",
    "d": "M28 10 L36 10 L40 24 L40 56 C40 59 37 60 32 60 C27 60 24 59 24 56 L24 24 Z",
    "fill": "elixir-g1",
    "opacity": 0.55
   },
   {
    "kind": "path",
    "d": "M24 34 C29 30 35 38 40 33 L40 56 C40 59 37 60 32 60 C27 60 24 59 24 56 Z",
    "fill": "elixir-g0"
   },
   {
    "kind": "polygon",
    "points": "32,14 35,21 32,28 29,21",
    "fill": "elixir-g0",
    "highlight": true
   },
   {
    "kind": "path",
    "d": "M28 38 L28 53",
    "fill": "#ffffff",
    "stroke": "#ffffff",
    "strokeWidth": 2.2,
    "opacity": 0.8,
    "highlight": true
   }
  ]
 },
 {
  "id": "antidote",
  "nameKo": "해독제",
  "nameEn": "Antidote",
  "category": "potion",
  "viewBox": "0 0 64 64",
  "gradients": [
   {
    "id": "antidote-g0",
    "kind": "linear",
    "x1": 0,
    "y1": 0,
    "x2": 0,
    "y2": 1,
    "stops": [
     {
      "offset": 0,
      "color": "#b8f58a"
     },
     {
      "offset": 0.55,
      "color": "#4fae2e"
     },
     {
      "offset": 1,
      "color": "#1e520f"
     }
    ]
   },
   {
    "id": "antidote-g1",
    "kind": "linear",
    "x1": 0,
    "y1": 0,
    "x2": 0,
    "y2": 1,
    "stops": [
     {
      "offset": 0,
      "color": "#dfe8f2"
     },
     {
      "offset": 0.55,
      "color": "#7e95ad"
     },
     {
      "offset": 1,
      "color": "#36475c"
     }
    ]
   },
   {
    "id": "antidote-g2",
    "kind": "linear",
    "x1": 0,
    "y1": 0,
    "x2": 0,
    "y2": 1,
    "stops": [
     {
      "offset": 0,
      "color": "#3a3f4a"
     },
     {
      "offset": 0.55,
      "color": "#22262f"
     },
     {
      "offset": 1,
      "color": "#0e1015"
     }
    ]
   }
  ],
  "layers": [
   {
    "kind": "rect",
    "x": 27.0,
    "y": 4.0,
    "width": 10.0,
    "height": 8.0,
    "rx": 2.0,
    "fill": "antidote-g2"
   },
   {
    "kind": "rect",
    "x": 24.0,
    "y": 12.0,
    "width": 16.0,
    "height": 44.0,
    "rx": 7.0,
    "fill": "antidote-g1",
    "opacity": 0.45
   },
   {
    "kind": "path",
    "d": "M24 34 C29 30 35 38 40 33 L40 49 C40 53 37 56 32 56 C27 56 24 53 24 49 Z",
    "fill": "antidote-g0"
   },
   {
    "kind": "path",
    "d": "M32 20 C36 26 37 29 32 33 C27 29 28 26 32 20 Z",
    "fill": "antidote-g0",
    "highlight": true
   },
   {
    "kind": "path",
    "d": "M28 18 L28 48",
    "fill": "#ffffff",
    "stroke": "#ffffff",
    "strokeWidth": 2,
    "opacity": 0.75,
    "highlight": true
   }
  ]
 },
 {
  "id": "gold_coins",
  "nameKo": "금화",
  "nameEn": "Gold Coins",
  "category": "loot",
  "viewBox": "0 0 64 64",
  "gradients": [
   {
    "id": "gold_coins-g0",
    "kind": "linear",
    "x1": 0,
    "y1": 0,
    "x2": 0,
    "y2": 1,
    "stops": [
     {
      "offset": 0,
      "color": "#ffeeb0"
     },
     {
      "offset": 0.55,
      "color": "#e0a81e"
     },
     {
      "offset": 1,
      "color": "#7a5410"
     }
    ]
   },
   {
    "id": "gold_coins-g1",
    "kind": "linear",
    "x1": 0,
    "y1": 0,
    "x2": 0,
    "y2": 1,
    "stops": [
     {
      "offset": 0,
      "color": "#fff6d8"
     },
     {
      "offset": 0.55,
      "color": "#f0c94e"
     },
     {
      "offset": 1,
      "color": "#9a6e14"
     }
    ]
   },
   {
    "id": "gold_coins-g2",
    "kind": "linear",
    "x1": 0,
    "y1": 0,
    "x2": 0,
    "y2": 1,
    "stops": [
     {
      "offset": 0,
      "color": "#c98d2e"
     },
     {
      "offset": 0.55,
      "color": "#8a5f14"
     },
     {
      "offset": 1,
      "color": "#4a3208"
     }
    ]
   }
  ],
  "layers": [
   {
    "kind": "ellipse",
    "cx": 24.0,
    "cy": 48.0,
    "rx": 16.0,
    "ry": 8.0,
    "fill": "gold_coins-g2"
   },
   {
    "kind": "ellipse",
    "cx": 24.0,
    "cy": 42.0,
    "rx": 16.0,
    "ry": 8.0,
    "fill": "gold_coins-g0"
   },
   {
    "kind": "ellipse",
    "cx": 40.0,
    "cy": 34.0,
    "rx": 16.0,
    "ry": 8.0,
    "fill": "gold_coins-g2"
   },
   {
    "kind": "ellipse",
    "cx": 40.0,
    "cy": 28.0,
    "rx": 16.0,
    "ry": 8.0,
    "fill": "gold_coins-g1"
   },
   {
    "kind": "ellipse",
    "cx": 32.0,
    "cy": 18.0,
    "rx": 13.0,
    "ry": 7.0,
    "fill": "gold_coins-g0"
   },
   {
    "kind": "path",
    "d": "M23 15 C27 13 34 13 38 15",
    "fill": "#ffffff",
    "stroke": "#ffffff",
    "strokeWidth": 2,
    "opacity": 0.85,
    "highlight": true
   },
   {
    "kind": "circle",
    "cx": 32.0,
    "cy": 18.0,
    "r": 3.0,
    "fill": "gold_coins-g2",
    "highlight": true
   }
  ]
 },
 {
  "id": "gem_ruby",
  "nameKo": "루비",
  "nameEn": "Ruby Gem",
  "category": "loot",
  "viewBox": "0 0 64 64",
  "gradients": [
   {
    "id": "gem_ruby-g0",
    "kind": "linear",
    "x1": 0,
    "y1": 0,
    "x2": 0,
    "y2": 1,
    "stops": [
     {
      "offset": 0,
      "color": "#ff9ab0"
     },
     {
      "offset": 0.55,
      "color": "#d92e5a"
     },
     {
      "offset": 1,
      "color": "#6e1230"
     }
    ]
   },
   {
    "id": "gem_ruby-g1",
    "kind": "linear",
    "x1": 0,
    "y1": 0,
    "x2": 0,
    "y2": 1,
    "stops": [
     {
      "offset": 0,
      "color": "#ffd3dd"
     },
     {
      "offset": 0.55,
      "color": "#ff6a8a"
     },
     {
      "offset": 1,
      "color": "#a81e42"
     }
    ]
   },
   {
    "id": "gem_ruby-g2",
    "kind": "linear",
    "x1": 0,
    "y1": 0,
    "x2": 0,
    "y2": 1,
    "stops": [
     {
      "offset": 0,
      "color": "#7a0f2c"
     },
     {
      "offset": 0.55,
      "color": "#4a081a"
     },
     {
      "offset": 1,
      "color": "#22040e"
     }
    ]
   }
  ],
  "layers": [
   {
    "kind": "polygon",
    "points": "18,14 46,14 56,28 32,58 8,28",
    "fill": "gem_ruby-g0"
   },
   {
    "kind": "polygon",
    "points": "18,14 32,28 8,28",
    "fill": "gem_ruby-g1",
    "highlight": true
   },
   {
    "kind": "polygon",
    "points": "46,14 56,28 32,28",
    "fill": "gem_ruby-g2",
    "opacity": 0.8
   },
   {
    "kind": "polygon",
    "points": "32,28 56,28 32,58",
    "fill": "gem_ruby-g2",
    "opacity": 0.55
   },
   {
    "kind": "path",
    "d": "M18 14 L46 14 L32 28 Z",
    "fill": "#ffffff",
    "opacity": 0.35,
    "highlight": true
   },
   {
    "kind": "circle",
    "cx": 22.0,
    "cy": 20.0,
    "r": 2.2,
    "fill": "#ffffff",
    "opacity": 0.95,
    "highlight": true
   }
  ]
 },
 {
  "id": "treasure_chest",
  "nameKo": "보물상자",
  "nameEn": "Treasure Chest",
  "category": "loot",
  "viewBox": "0 0 64 64",
  "gradients": [
   {
    "id": "treasure_chest-g0",
    "kind": "linear",
    "x1": 0,
    "y1": 0,
    "x2": 0,
    "y2": 1,
    "stops": [
     {
      "offset": 0,
      "color": "#9a6a3c"
     },
     {
      "offset": 0.55,
      "color": "#654321"
     },
     {
      "offset": 1,
      "color": "#33200f"
     }
    ]
   },
   {
    "id": "treasure_chest-g1",
    "kind": "linear",
    "x1": 0,
    "y1": 0,
    "x2": 0,
    "y2": 1,
    "stops": [
     {
      "offset": 0,
      "color": "#ffd98a"
     },
     {
      "offset": 0.55,
      "color": "#b97e22"
     },
     {
      "offset": 1,
      "color": "#5f3d0e"
     }
    ]
   },
   {
    "id": "treasure_chest-g2",
    "kind": "linear",
    "x1": 0,
    "y1": 0,
    "x2": 0,
    "y2": 1,
    "stops": [
     {
      "offset": 0,
      "color": "#5a3a20"
     },
     {
      "offset": 0.55,
      "color": "#3a2412"
     },
     {
      "offset": 1,
      "color": "#1c1006"
     }
    ]
   }
  ],
  "layers": [
   {
    "kind": "path",
    "d": "M10 28 C10 16 20 10 32 10 C44 10 54 16 54 28 Z",
    "fill": "treasure_chest-g0"
   },
   {
    "kind": "rect",
    "x": 10.0,
    "y": 28.0,
    "width": 44.0,
    "height": 26.0,
    "rx": 3.0,
    "fill": "treasure_chest-g2"
   },
   {
    "kind": "rect",
    "x": 10.0,
    "y": 28.0,
    "width": 44.0,
    "height": 6.0,
    "rx": 2.0,
    "fill": "treasure_chest-g1"
   },
   {
    "kind": "rect",
    "x": 28.0,
    "y": 24.0,
    "width": 8.0,
    "height": 16.0,
    "rx": 2.0,
    "fill": "treasure_chest-g1"
   },
   {
    "kind": "circle",
    "cx": 32.0,
    "cy": 33.0,
    "r": 3.2,
    "fill": "#2e1c0e"
   },
   {
    "kind": "path",
    "d": "M16 20 C20 15 26 13 31 13",
    "fill": "#ffffff",
    "stroke": "#ffffff",
    "strokeWidth": 2,
    "opacity": 0.6,
    "highlight": true
   },
   {
    "kind": "circle",
    "cx": 32.0,
    "cy": 44.0,
    "r": 2.4,
    "fill": "treasure_chest-g1",
    "highlight": true
   }
  ]
 },
 {
  "id": "scroll",
  "nameKo": "고대 두루마리",
  "nameEn": "Ancient Scroll",
  "category": "loot",
  "viewBox": "0 0 64 64",
  "gradients": [
   {
    "id": "scroll-g0",
    "kind": "linear",
    "x1": 0,
    "y1": 0,
    "x2": 0,
    "y2": 1,
    "stops": [
     {
      "offset": 0,
      "color": "#fff3d8"
     },
     {
      "offset": 0.55,
      "color": "#e6c98a"
     },
     {
      "offset": 1,
      "color": "#9a7a3e"
     }
    ]
   },
   {
    "id": "scroll-g1",
    "kind": "linear",
    "x1": 0,
    "y1": 0,
    "x2": 0,
    "y2": 1,
    "stops": [
     {
      "offset": 0,
      "color": "#c98d4e"
     },
     {
      "offset": 0.55,
      "color": "#8a5a28"
     },
     {
      "offset": 1,
      "color": "#4a2c10"
     }
    ]
   },
   {
    "id": "scroll-g2",
    "kind": "linear",
    "x1": 0,
    "y1": 0,
    "x2": 0,
    "y2": 1,
    "stops": [
     {
      "offset": 0,
      "color": "#8a2b32"
     },
     {
      "offset": 0.55,
      "color": "#5a1a20"
     },
     {
      "offset": 1,
      "color": "#2a0d10"
     }
    ]
   }
  ],
  "layers": [
   {
    "kind": "path",
    "d": "M18 8 L46 8 L46 52 C46 57 40 58 36 55 L18 55 Z",
    "fill": "scroll-g0"
   },
   {
    "kind": "ellipse",
    "cx": 18.0,
    "cy": 31.0,
    "rx": 5.0,
    "ry": 23.0,
    "fill": "scroll-g1"
   },
   {
    "kind": "ellipse",
    "cx": 46.0,
    "cy": 31.0,
    "rx": 5.0,
    "ry": 23.0,
    "fill": "scroll-g1"
   },
   {
    "kind": "path",
    "d": "M24 20 L40 20 M24 28 L40 28 M24 36 L36 36",
    "fill": "none",
    "stroke": "#8a6a34",
    "strokeWidth": 2.2
   },
   {
    "kind": "circle",
    "cx": 32.0,
    "cy": 46.0,
    "r": 5.0,
    "fill": "scroll-g2"
   },
   {
    "kind": "path",
    "d": "M29 43 L35 49 M35 43 L29 49",
    "fill": "#ffd3d8",
    "stroke": "#ffd3d8",
    "strokeWidth": 1.6,
    "highlight": true
   },
   {
    "kind": "path",
    "d": "M21 12 L21 50",
    "fill": "#ffffff",
    "stroke": "#ffffff",
    "strokeWidth": 1.8,
    "opacity": 0.65,
    "highlight": true
   }
  ]
 }
]
);

export const ICON_IDS = Object.freeze(ITEM_ICONS_HD.map((icon) => icon.id));
