// QQ1 — 4직업 스킬·패시브 고퀄 SVG 아이콘 팩2 (16종: 직업당 스킬 3 + 패시브 1)
// 본편 4직업(warrior/mage/rogue/ranger) 기준. paladin/archer는 등록되지 않은 직업이라 거부한다.
// OO2 기준 적용: 양수 크기 직렬화(0.0001이 "0"으로 반올림되지 않음),
// 인라인 ID 충돌 방지 접두사(호출마다 고유, options.idPrefix 명시 시 결정론).
// 순수 ES module 데이터 카탈로그. DOM/Math.random/외부 참조 없음.
// 오염 입력은 descriptor 스냅샷으로 읽어 던지는 getter/접근자도 예외 없이 거부한다(fail-closed).
// 숫자와 좌표는 테스트 가설이며, 실제 화면 렌더 품질은 별도 검증 대상이다.

export const VERIFICATION_LEVELS = Object.freeze({
  dataDefinition: 'verified-by-unit-tests',
  svgStringGeneration: 'verified-by-unit-tests',
  failClosedValidation: 'verified-by-unit-tests',
  browserRender: 'unverified',
  mainGameIntegration: 'unverified',
  realDevice: 'unverified',
});

export const SKILL_JOBS = Object.freeze(['warrior', 'mage', 'rogue', 'ranger']);
export const SKILL_KINDS = Object.freeze(['skill', 'passive']);
export const EXPECTED_ICON_COUNT = 16;
export const EXPECTED_JOB_COUNTS = Object.freeze({ warrior: 4, mage: 4, rogue: 4, ranger: 4 });
export const EXPECTED_KIND_COUNTS = Object.freeze({ skill: 12, passive: 4 });

const HEX_RE = /^#[0-9a-fA-F]{6}$/;
const ID_RE = /^[a-z][a-z0-9_]{1,40}$/;
const GRADIENT_ID_RE = /^[a-z][a-z0-9_-]{1,60}$/;
const PATH_RE = /^[MmLlHhVvCcSsQqTtAaZz0-9\s.,-]+$/;
const POINTS_RE = /^-?\d+(\.\d+)?(,-?\d+(\.\d+)?)(\s+-?\d+(\.\d+)?,-?\d+(\.\d+)?)+$/;
const FORBIDDEN_RE = /(<|>|&|"|')/;
const NAME_EN_RE = /^[A-Za-z][A-Za-z -]{0,40}$/;
const LAYER_KINDS = Object.freeze(['path', 'polygon', 'circle', 'ellipse', 'rect']);
const ICON_KEYS = Object.freeze(['id', 'nameKo', 'nameEn', 'job', 'kind', 'viewBox', 'gradients', 'layers']);
const GRADIENT_KEYS = Object.freeze(['id', 'kind', 'x1', 'y1', 'x2', 'y2', 'stops']);
const STOP_KEYS = Object.freeze(['offset', 'color']);
const LAYER_KEYS = Object.freeze(['kind', 'd', 'points', 'cx', 'cy', 'r', 'rx', 'ry', 'x', 'y', 'width', 'height', 'fill', 'stroke', 'strokeWidth', 'opacity', 'highlight', 'rotate']);
const MAX_LAYERS = 24;
const MAX_GRADIENTS = 4;
const MAX_STRING = 400;

// 던지는 getter/접근자/심볼 키/순환 참조를 값 읽기 없이 거부하는 스냅샷.
// 성공하면 순수 데이터 복제본을 돌려준다.
function snapshotValue(v, seen, depth) {
  if (v === null || typeof v === 'string' || typeof v === 'boolean' || typeof v === 'number') {
    return { ok: true, value: v };
  }
  if (typeof v !== 'object' || depth > 8 || seen.has(v)) return { ok: false };
  seen.add(v);
  try {
    const ownKeys = Reflect.ownKeys(v);
    if (ownKeys.some((k) => typeof k === 'symbol')) return { ok: false };
    const descriptors = Object.getOwnPropertyDescriptors(v);
    if (Array.isArray(v)) {
      const lenDesc = descriptors.length;
      if (!lenDesc || !('value' in lenDesc) || !Number.isInteger(lenDesc.value) || lenDesc.value < 0 || lenDesc.value > 1000) return { ok: false };
      const out = [];
      for (let i = 0; i < lenDesc.value; i += 1) {
        const d = descriptors[String(i)];
        if (!d || !('value' in d)) return { ok: false }; // sparse/accessor 거부
        const s = snapshotValue(d.value, seen, depth + 1);
        if (!s.ok) return { ok: false };
        out.push(s.value);
      }
      // 인덱스/length 외 추가 키 거부
      if (ownKeys.length !== lenDesc.value + 1) return { ok: false };
      return { ok: true, value: out };
    }
    const proto = Object.getPrototypeOf(v);
    if (proto !== Object.prototype && proto !== null) return { ok: false };
    const out = {};
    for (const k of ownKeys) {
      const d = descriptors[k];
      if (!d || !('value' in d)) return { ok: false }; // getter/setter 거부
      const s = snapshotValue(d.value, seen, depth + 1);
      if (!s.ok) return { ok: false };
      Object.defineProperty(out, k, { value: s.value, enumerable: true, writable: true, configurable: true });
    }
    return { ok: true, value: out };
  } catch {
    return { ok: false };
  } finally {
    seen.delete(v);
  }
}
function snapshot(v) { return snapshotValue(v, new Set(), 0); }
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
function hasOnlyKeys(obj, allowed) { return Object.keys(obj).every((k) => allowed.includes(k)); }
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
function inCanvas(v) { return isFiniteNumber(v) && v >= 0 && v <= 64; }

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
    } else {
      const nums = layer.d.match(/-?\d+(\.\d+)?/g) || [];
      if (nums.length === 0 || nums.some((n) => { const v = Number(n); return !Number.isFinite(v) || v < -64 || v > 128; })) {
        errors.push(`${iconId}:layer:path-out-of-range`);
      }
    }
  } else if (layer.kind === 'polygon') {
    if (typeof layer.points !== 'string' || layer.points.length > MAX_STRING || !POINTS_RE.test(layer.points)) {
      errors.push(`${iconId}:layer:bad-points`);
    } else if (layer.points.split(/[\s,]+/).some((n) => !inCanvas(Number(n)))) {
      errors.push(`${iconId}:layer:points-out-of-canvas`);
    }
  } else if (layer.kind === 'circle') {
    if (!inCanvas(layer.cx) || !inCanvas(layer.cy) || !isFiniteNumber(layer.r) || layer.r <= 0 || layer.r > 32) {
      errors.push(`${iconId}:layer:bad-circle`);
    }
  } else if (layer.kind === 'ellipse') {
    if (!inCanvas(layer.cx) || !inCanvas(layer.cy) || !isFiniteNumber(layer.rx) || !isFiniteNumber(layer.ry)
      || layer.rx <= 0 || layer.ry <= 0 || layer.rx > 32 || layer.ry > 32) errors.push(`${iconId}:layer:bad-ellipse`);
  } else if (layer.kind === 'rect') {
    if (!inCanvas(layer.x) || !inCanvas(layer.y) || !isFiniteNumber(layer.width) || !isFiniteNumber(layer.height)
      || layer.width <= 0 || layer.height <= 0 || layer.width > 64 || layer.height > 64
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
export function validateSkillIconCatalog(catalog = SKILL_ICONS_HD_V44) {
  const snap = snapshot(catalog);
  if (!snap.ok) return { ok: false, errors: ['catalog:not-plain-data'] };
  const data = snap.value;
  const errors = [];
  if (!isDenseArray(data)) return { ok: false, errors: ['catalog:not-dense-array'] };
  if (data.length !== EXPECTED_ICON_COUNT) errors.push(`catalog:count:${data.length}`);
  const seenIds = new Set();
  const seenGradientIds = new Set();
  const jobCounts = { warrior: 0, mage: 0, rogue: 0, ranger: 0 };
  const kindCounts = { skill: 0, passive: 0 };
  const jobPassive = { warrior: 0, mage: 0, rogue: 0, ranger: 0 };
  for (let i = 0; i < data.length; i += 1) {
    const icon = data[i];
    if (!isPlainObject(icon)) { errors.push(`catalog[${i}]:not-plain-object`); continue; }
    if (!hasOnlyKeys(icon, ICON_KEYS)) errors.push(`catalog[${i}]:unknown-key`);
    const idOk = typeof icon.id === 'string' && ID_RE.test(icon.id);
    const label = idOk ? icon.id : `catalog[${i}]`;
    if (!idOk) errors.push(`${label}:bad-id`);
    else {
      if (seenIds.has(icon.id)) errors.push(`${label}:duplicate-id`);
      seenIds.add(icon.id);
    }
    if (!isSafeText(icon.nameKo)) errors.push(`${label}:bad-name-ko`);
    if (typeof icon.nameEn !== 'string' || !NAME_EN_RE.test(icon.nameEn)) errors.push(`${label}:bad-name-en`);
    const jobOk = SKILL_JOBS.includes(icon.job);
    if (!jobOk) errors.push(`${label}:bad-job`);
    else jobCounts[icon.job] += 1;
    const kindOk = SKILL_KINDS.includes(icon.kind);
    if (!kindOk) errors.push(`${label}:bad-kind`);
    else kindCounts[icon.kind] += 1;
    if (jobOk && icon.kind === 'passive') jobPassive[icon.job] += 1;
    if (icon.viewBox !== '0 0 64 64') errors.push(`${label}:bad-viewbox`);
    if (!isDenseArray(icon.gradients) || icon.gradients.length < 2 || icon.gradients.length > MAX_GRADIENTS) {
      errors.push(`${label}:bad-gradients`);
    } else {
      for (const g of icon.gradients) validateGradient(g, label, errors, seenGradientIds);
    }
    const gradientIds = new Set(isDenseArray(icon.gradients)
      ? icon.gradients.filter(isPlainObject).map((g) => g.id).filter((v) => typeof v === 'string')
      : []);
    if (!isDenseArray(icon.layers) || icon.layers.length < 4 || icon.layers.length > MAX_LAYERS) {
      errors.push(`${label}:bad-layers`);
    } else {
      for (const layer of icon.layers) validateLayer(layer, label, errors, gradientIds);
      if (!icon.layers.some((l) => isPlainObject(l) && l.highlight === true)) errors.push(`${label}:no-highlight-layer`);
      const usedGradients = new Set(icon.layers.filter(isPlainObject).map((l) => l.fill).filter((f) => gradientIds.has(f)));
      if (usedGradients.size < 2) errors.push(`${label}:fewer-than-2-gradients-used`);
    }
  }
  for (const job of SKILL_JOBS) {
    if (jobCounts[job] !== EXPECTED_JOB_COUNTS[job]) errors.push(`catalog:job-count:${job}:${jobCounts[job]}`);
    if (jobPassive[job] !== 1) errors.push(`catalog:job-passive-count:${job}:${jobPassive[job]}`);
  }
  for (const kind of SKILL_KINDS) {
    if (kindCounts[kind] !== EXPECTED_KIND_COUNTS[kind]) errors.push(`catalog:kind-count:${kind}:${kindCounts[kind]}`);
  }
  return { ok: errors.length === 0, errors };
}

export function getSkillIcon(id) {
  if (typeof id !== 'string' || !ID_RE.test(id)) return null;
  const found = SKILL_ICONS_HD_V44.find((icon) => icon.id === id);
  return found ? deepFreeze(deepCopy(found)) : null;
}

export function listSkillIcons(filter = {}) {
  const snap = snapshot(filter);
  if (!snap.ok || !isPlainObject(snap.value)) return { ok: false, errors: ['filter:not-plain-object'], icons: [] };
  const f = snap.value;
  if (!hasOnlyKeys(f, ['job', 'kind'])) return { ok: false, errors: ['filter:unknown-key'], icons: [] };
  if (f.job !== undefined && !SKILL_JOBS.includes(f.job)) return { ok: false, errors: ['filter:bad-job'], icons: [] };
  if (f.kind !== undefined && !SKILL_KINDS.includes(f.kind)) return { ok: false, errors: ['filter:bad-kind'], icons: [] };
  const icons = SKILL_ICONS_HD_V44.filter((i) =>
    (f.job === undefined || i.job === f.job) && (f.kind === undefined || i.kind === f.kind));
  return { ok: true, errors: [], icons: deepFreeze(deepCopy(icons)) };
}

function escapeXmlText(s) {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&apos;');
}
function num(v) { return String(Math.round(v * 1000) / 1000); }
// size는 0.0001 같은 작은 양수도 0으로 반올림되지 않게 유효숫자를 보존한다(OO2 기준).
function formatSize(v) { return String(Number(v.toPrecision(12))); }
const ID_PREFIX_RE = /^[a-z][a-z0-9_-]{0,40}$/;
// 같은 아이콘을 한 문서에 인라인으로 여러 번 넣어도 gradient id가 겹치지 않게
// 호출마다 고유 접두사를 붙인다. options.idPrefix를 주면 결정론 출력이 된다(OO2 기준).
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
export function buildSkillIconSvg(id, options = {}) {
  const snap = snapshot(options);
  if (!snap.ok || !isPlainObject(snap.value)) return { ok: false, errors: ['options:not-plain-object'] };
  const opts = snap.value;
  if (!hasOnlyKeys(opts, ['size', 'title', 'idPrefix'])) return { ok: false, errors: ['options:unknown-key'] };
  const icon = getSkillIcon(id);
  if (!icon) return { ok: false, errors: ['unknown-icon-id'] };
  const size = opts.size === undefined ? 64 : opts.size;
  if (!isFiniteNumber(size) || size <= 0 || size > 512) return { ok: false, errors: ['options:bad-size'] };
  const title = opts.title === undefined ? icon.nameKo : opts.title;
  if (typeof title !== 'string' || title.length === 0 || title.length > 80) return { ok: false, errors: ['options:bad-title'] };
  if (opts.idPrefix !== undefined
    && (typeof opts.idPrefix !== 'string' || !ID_PREFIX_RE.test(opts.idPrefix))) {
    return { ok: false, errors: ['options:bad-id-prefix'] };
  }
  svgInstanceCounter += 1;
  const prefix = opts.idPrefix === undefined ? `qq1i${svgInstanceCounter}` : opts.idPrefix;
  const gradientIdMap = new Map(icon.gradients.map((g) => [g.id, `${prefix}-${g.id}`]));
  const defs = icon.gradients.map((g) => {
    const stops = g.stops.map((s) => `<stop offset="${num(s.offset)}" stop-color="${s.color}"/>`).join('');
    return `<linearGradient id="${gradientIdMap.get(g.id)}" x1="${num(g.x1)}" y1="${num(g.y1)}" x2="${num(g.x2)}" y2="${num(g.y2)}">${stops}</linearGradient>`;
  }).join('');
  const body = icon.layers.map((layer) => layerToSvg(layer, gradientIdMap)).join('');
  const svg = `<svg viewBox="${icon.viewBox}" width="${formatSize(size)}" height="${formatSize(size)}" role="img" aria-label="${escapeXmlText(title)}"><title>${escapeXmlText(title)}</title><defs>${defs}</defs>${body}</svg>`;
  return { ok: true, errors: [], svg };
}

export const SKILL_ICONS_HD_V44 = deepFreeze(
[
 {
  "id": "shield_bash",
  "nameKo": "방패 강타",
  "nameEn": "Shield Bash",
  "job": "warrior",
  "kind": "skill",
  "viewBox": "0 0 64 64",
  "gradients": [
   {
    "id": "shield_bash-bg",
    "kind": "linear",
    "x1": 0,
    "y1": 0,
    "x2": 1,
    "y2": 1,
    "stops": [
     {
      "offset": 0,
      "color": "#3a2a1a"
     },
     {
      "offset": 0.55,
      "color": "#171008"
     },
     {
      "offset": 1,
      "color": "#3a2a1a"
     }
    ]
   },
   {
    "id": "shield_bash-main",
    "kind": "linear",
    "x1": 0,
    "y1": 0,
    "x2": 1,
    "y2": 1,
    "stops": [
     {
      "offset": 0,
      "color": "#e8c877"
     },
     {
      "offset": 0.55,
      "color": "#8a5a1e"
     },
     {
      "offset": 1,
      "color": "#e8c877"
     }
    ]
   },
   {
    "id": "shield_bash-accent",
    "kind": "linear",
    "x1": 0,
    "y1": 0,
    "x2": 1,
    "y2": 1,
    "stops": [
     {
      "offset": 0,
      "color": "#fff3c4"
     },
     {
      "offset": 0.55,
      "color": "#c98f2e"
     },
     {
      "offset": 1,
      "color": "#fff3c4"
     }
    ]
   }
  ],
  "layers": [
   {
    "kind": "rect",
    "x": 2,
    "y": 2,
    "width": 60,
    "height": 60,
    "rx": 12,
    "fill": "shield_bash-bg",
    "stroke": "#2a1a08",
    "strokeWidth": 2
   },
   {
    "kind": "polygon",
    "points": "54,6 58,10 54,14 50,10",
    "fill": "shield_bash-accent",
    "opacity": 0.9
   },
   {
    "kind": "path",
    "d": "M32 10 L50 16 V32 C50 44 42 51 32 56 C22 51 14 44 14 32 V16 Z",
    "fill": "shield_bash-main",
    "stroke": "#2a1a08",
    "strokeWidth": 1.5
   },
   {
    "kind": "path",
    "d": "M32 16 L44 20 V32 C44 40 39 45 32 49 C25 45 20 40 20 32 V20 Z",
    "fill": "shield_bash-accent",
    "stroke": "#2a1a08",
    "strokeWidth": 1.5
   },
   {
    "kind": "circle",
    "cx": 32,
    "cy": 32,
    "r": 7,
    "fill": "shield_bash-main",
    "stroke": "#2a1a08",
    "strokeWidth": 1.5
   },
   {
    "kind": "polygon",
    "points": "32,14 35,24 32,21 29,24",
    "fill": "shield_bash-accent",
    "stroke": "#2a1a08",
    "strokeWidth": 1.5
   },
   {
    "kind": "ellipse",
    "cx": 22,
    "cy": 14,
    "rx": 12,
    "ry": 5,
    "fill": "#ffffff",
    "opacity": 0.22,
    "highlight": true,
    "rotate": -18
   }
  ]
 },
 {
  "id": "whirlwind_slash",
  "nameKo": "회전 베기",
  "nameEn": "Whirlwind Slash",
  "job": "warrior",
  "kind": "skill",
  "viewBox": "0 0 64 64",
  "gradients": [
   {
    "id": "whirlwind_slash-bg",
    "kind": "linear",
    "x1": 0,
    "y1": 0,
    "x2": 1,
    "y2": 1,
    "stops": [
     {
      "offset": 0,
      "color": "#33241c"
     },
     {
      "offset": 0.55,
      "color": "#140c08"
     },
     {
      "offset": 1,
      "color": "#33241c"
     }
    ]
   },
   {
    "id": "whirlwind_slash-main",
    "kind": "linear",
    "x1": 0,
    "y1": 0,
    "x2": 1,
    "y2": 1,
    "stops": [
     {
      "offset": 0,
      "color": "#f0d9a0"
     },
     {
      "offset": 0.55,
      "color": "#9a6a2a"
     },
     {
      "offset": 1,
      "color": "#f0d9a0"
     }
    ]
   },
   {
    "id": "whirlwind_slash-accent",
    "kind": "linear",
    "x1": 0,
    "y1": 0,
    "x2": 1,
    "y2": 1,
    "stops": [
     {
      "offset": 0,
      "color": "#ffffff"
     },
     {
      "offset": 0.55,
      "color": "#d9a441"
     },
     {
      "offset": 1,
      "color": "#ffffff"
     }
    ]
   }
  ],
  "layers": [
   {
    "kind": "rect",
    "x": 2,
    "y": 2,
    "width": 60,
    "height": 60,
    "rx": 12,
    "fill": "whirlwind_slash-bg",
    "stroke": "#241408",
    "strokeWidth": 2
   },
   {
    "kind": "polygon",
    "points": "54,6 58,10 54,14 50,10",
    "fill": "whirlwind_slash-accent",
    "opacity": 0.9
   },
   {
    "kind": "path",
    "d": "M12 40 C20 22 40 14 54 20 C42 24 30 32 24 46 C20 44 15 43 12 40 Z",
    "fill": "whirlwind_slash-main",
    "stroke": "#241408",
    "strokeWidth": 1.5
   },
   {
    "kind": "path",
    "d": "M52 26 C44 44 24 52 10 46 C22 42 34 34 40 20 C44 22 49 24 52 26 Z",
    "fill": "whirlwind_slash-accent",
    "stroke": "#241408",
    "strokeWidth": 1.5
   },
   {
    "kind": "circle",
    "cx": 32,
    "cy": 33,
    "r": 5,
    "fill": "whirlwind_slash-main",
    "stroke": "#241408",
    "strokeWidth": 1.5
   },
   {
    "kind": "polygon",
    "points": "54,20 48,16 50,24",
    "fill": "whirlwind_slash-accent",
    "stroke": "#241408",
    "strokeWidth": 1.5
   },
   {
    "kind": "ellipse",
    "cx": 22,
    "cy": 14,
    "rx": 12,
    "ry": 5,
    "fill": "#ffffff",
    "opacity": 0.22,
    "highlight": true,
    "rotate": -18
   }
  ]
 },
 {
  "id": "war_cry",
  "nameKo": "전투 함성",
  "nameEn": "War Cry",
  "job": "warrior",
  "kind": "skill",
  "viewBox": "0 0 64 64",
  "gradients": [
   {
    "id": "war_cry-bg",
    "kind": "linear",
    "x1": 0,
    "y1": 0,
    "x2": 1,
    "y2": 1,
    "stops": [
     {
      "offset": 0,
      "color": "#3d1f14"
     },
     {
      "offset": 0.55,
      "color": "#180a06"
     },
     {
      "offset": 1,
      "color": "#3d1f14"
     }
    ]
   },
   {
    "id": "war_cry-main",
    "kind": "linear",
    "x1": 0,
    "y1": 0,
    "x2": 1,
    "y2": 1,
    "stops": [
     {
      "offset": 0,
      "color": "#ffb35c"
     },
     {
      "offset": 0.55,
      "color": "#b84a12"
     },
     {
      "offset": 1,
      "color": "#ffb35c"
     }
    ]
   },
   {
    "id": "war_cry-accent",
    "kind": "linear",
    "x1": 0,
    "y1": 0,
    "x2": 1,
    "y2": 1,
    "stops": [
     {
      "offset": 0,
      "color": "#ffe9b0"
     },
     {
      "offset": 0.55,
      "color": "#e07a1e"
     },
     {
      "offset": 1,
      "color": "#ffe9b0"
     }
    ]
   }
  ],
  "layers": [
   {
    "kind": "rect",
    "x": 2,
    "y": 2,
    "width": 60,
    "height": 60,
    "rx": 12,
    "fill": "war_cry-bg",
    "stroke": "#2a1006",
    "strokeWidth": 2
   },
   {
    "kind": "polygon",
    "points": "54,6 58,10 54,14 50,10",
    "fill": "war_cry-accent",
    "opacity": 0.9
   },
   {
    "kind": "polygon",
    "points": "18,26 38,18 38,46 18,38",
    "fill": "war_cry-main",
    "stroke": "#2a1006",
    "strokeWidth": 1.5
   },
   {
    "kind": "rect",
    "x": 14,
    "y": 27,
    "width": 6,
    "height": 10,
    "rx": 2,
    "fill": "war_cry-accent",
    "stroke": "#2a1006",
    "strokeWidth": 1.5
   },
   {
    "kind": "path",
    "d": "M44 22 C50 27 50 37 44 42",
    "fill": "none",
    "stroke": "#ffd98a",
    "strokeWidth": 3
   },
   {
    "kind": "path",
    "d": "M49 17 C58 25 58 39 49 47",
    "fill": "none",
    "stroke": "#ffb35c",
    "strokeWidth": 3
   },
   {
    "kind": "ellipse",
    "cx": 22,
    "cy": 14,
    "rx": 12,
    "ry": 5,
    "fill": "#ffffff",
    "opacity": 0.22,
    "highlight": true,
    "rotate": -18
   }
  ]
 },
 {
  "id": "iron_skin",
  "nameKo": "철벽 피부",
  "nameEn": "Iron Skin",
  "job": "warrior",
  "kind": "passive",
  "viewBox": "0 0 64 64",
  "gradients": [
   {
    "id": "iron_skin-bg",
    "kind": "linear",
    "x1": 0,
    "y1": 0,
    "x2": 1,
    "y2": 1,
    "stops": [
     {
      "offset": 0,
      "color": "#262b33"
     },
     {
      "offset": 0.55,
      "color": "#0d1014"
     },
     {
      "offset": 1,
      "color": "#262b33"
     }
    ]
   },
   {
    "id": "iron_skin-main",
    "kind": "linear",
    "x1": 0,
    "y1": 0,
    "x2": 1,
    "y2": 1,
    "stops": [
     {
      "offset": 0,
      "color": "#c9d4e0"
     },
     {
      "offset": 0.55,
      "color": "#5d6b7a"
     },
     {
      "offset": 1,
      "color": "#c9d4e0"
     }
    ]
   },
   {
    "id": "iron_skin-accent",
    "kind": "linear",
    "x1": 0,
    "y1": 0,
    "x2": 1,
    "y2": 1,
    "stops": [
     {
      "offset": 0,
      "color": "#ffffff"
     },
     {
      "offset": 0.55,
      "color": "#93a5b8"
     },
     {
      "offset": 1,
      "color": "#ffffff"
     }
    ]
   }
  ],
  "layers": [
   {
    "kind": "rect",
    "x": 2,
    "y": 2,
    "width": 60,
    "height": 60,
    "rx": 12,
    "fill": "iron_skin-bg",
    "stroke": "#141a20",
    "strokeWidth": 2
   },
   {
    "kind": "circle",
    "cx": 32,
    "cy": 32,
    "r": 27,
    "fill": "none",
    "stroke": "#ffffff",
    "strokeWidth": 1.5,
    "opacity": 0.5
   },
   {
    "kind": "polygon",
    "points": "32,10 48,20 48,38 32,54 16,38 16,20",
    "fill": "iron_skin-main",
    "stroke": "#141a20",
    "strokeWidth": 1.5
   },
   {
    "kind": "polygon",
    "points": "32,17 42,23 42,36 32,47 22,36 22,23",
    "fill": "iron_skin-accent",
    "stroke": "#141a20",
    "strokeWidth": 1.5
   },
   {
    "kind": "path",
    "d": "M32 17 V47 M22 30 H42",
    "fill": "none",
    "stroke": "#2c3642",
    "strokeWidth": 2.5
   },
   {
    "kind": "circle",
    "cx": 32,
    "cy": 30,
    "r": 4,
    "fill": "iron_skin-main",
    "stroke": "#141a20",
    "strokeWidth": 1.5
   },
   {
    "kind": "ellipse",
    "cx": 22,
    "cy": 14,
    "rx": 12,
    "ry": 5,
    "fill": "#ffffff",
    "opacity": 0.22,
    "highlight": true,
    "rotate": -18
   }
  ]
 },
 {
  "id": "fireball",
  "nameKo": "화염구",
  "nameEn": "Fireball",
  "job": "mage",
  "kind": "skill",
  "viewBox": "0 0 64 64",
  "gradients": [
   {
    "id": "fireball-bg",
    "kind": "linear",
    "x1": 0,
    "y1": 0,
    "x2": 1,
    "y2": 1,
    "stops": [
     {
      "offset": 0,
      "color": "#33140c"
     },
     {
      "offset": 0.55,
      "color": "#140604"
     },
     {
      "offset": 1,
      "color": "#33140c"
     }
    ]
   },
   {
    "id": "fireball-main",
    "kind": "linear",
    "x1": 0,
    "y1": 0,
    "x2": 1,
    "y2": 1,
    "stops": [
     {
      "offset": 0,
      "color": "#ffcf5c"
     },
     {
      "offset": 0.55,
      "color": "#e04e0e"
     },
     {
      "offset": 1,
      "color": "#ffcf5c"
     }
    ]
   },
   {
    "id": "fireball-accent",
    "kind": "linear",
    "x1": 0,
    "y1": 0,
    "x2": 1,
    "y2": 1,
    "stops": [
     {
      "offset": 0,
      "color": "#fff6c9"
     },
     {
      "offset": 0.55,
      "color": "#ff8a2a"
     },
     {
      "offset": 1,
      "color": "#fff6c9"
     }
    ]
   }
  ],
  "layers": [
   {
    "kind": "rect",
    "x": 2,
    "y": 2,
    "width": 60,
    "height": 60,
    "rx": 12,
    "fill": "fireball-bg",
    "stroke": "#2a0e04",
    "strokeWidth": 2
   },
   {
    "kind": "polygon",
    "points": "54,6 58,10 54,14 50,10",
    "fill": "fireball-accent",
    "opacity": 0.9
   },
   {
    "kind": "path",
    "d": "M32 8 C38 18 48 24 48 37 C48 47 41 54 32 54 C23 54 16 47 16 37 C16 30 20 25 24 19 C25 24 27 26 29 27 C28 20 29 13 32 8 Z",
    "fill": "fireball-main",
    "stroke": "#2a0e04",
    "strokeWidth": 1.5
   },
   {
    "kind": "path",
    "d": "M32 26 C36 31 40 34 40 40 C40 46 36 50 32 50 C28 50 24 46 24 40 C24 34 28 31 32 26 Z",
    "fill": "fireball-accent",
    "stroke": "#2a0e04",
    "strokeWidth": 1.5
   },
   {
    "kind": "circle",
    "cx": 32,
    "cy": 42,
    "r": 4,
    "fill": "fireball-main",
    "stroke": "#2a0e04",
    "strokeWidth": 1.5
   },
   {
    "kind": "circle",
    "cx": 18,
    "cy": 18,
    "r": 2.5,
    "fill": "fireball-accent",
    "stroke": "#2a0e04",
    "strokeWidth": 1.5
   },
   {
    "kind": "ellipse",
    "cx": 22,
    "cy": 14,
    "rx": 12,
    "ry": 5,
    "fill": "#ffffff",
    "opacity": 0.22,
    "highlight": true,
    "rotate": -18
   }
  ]
 },
 {
  "id": "frost_nova",
  "nameKo": "서리 폭발",
  "nameEn": "Frost Nova",
  "job": "mage",
  "kind": "skill",
  "viewBox": "0 0 64 64",
  "gradients": [
   {
    "id": "frost_nova-bg",
    "kind": "linear",
    "x1": 0,
    "y1": 0,
    "x2": 1,
    "y2": 1,
    "stops": [
     {
      "offset": 0,
      "color": "#10262e"
     },
     {
      "offset": 0.55,
      "color": "#050f14"
     },
     {
      "offset": 1,
      "color": "#10262e"
     }
    ]
   },
   {
    "id": "frost_nova-main",
    "kind": "linear",
    "x1": 0,
    "y1": 0,
    "x2": 1,
    "y2": 1,
    "stops": [
     {
      "offset": 0,
      "color": "#bdefff"
     },
     {
      "offset": 0.55,
      "color": "#2e7fa8"
     },
     {
      "offset": 1,
      "color": "#bdefff"
     }
    ]
   },
   {
    "id": "frost_nova-accent",
    "kind": "linear",
    "x1": 0,
    "y1": 0,
    "x2": 1,
    "y2": 1,
    "stops": [
     {
      "offset": 0,
      "color": "#ffffff"
     },
     {
      "offset": 0.55,
      "color": "#6fd3f2"
     },
     {
      "offset": 1,
      "color": "#ffffff"
     }
    ]
   }
  ],
  "layers": [
   {
    "kind": "rect",
    "x": 2,
    "y": 2,
    "width": 60,
    "height": 60,
    "rx": 12,
    "fill": "frost_nova-bg",
    "stroke": "#0a1e28",
    "strokeWidth": 2
   },
   {
    "kind": "polygon",
    "points": "54,6 58,10 54,14 50,10",
    "fill": "frost_nova-accent",
    "opacity": 0.9
   },
   {
    "kind": "polygon",
    "points": "32,8 37,24 52,16 42,29 56,32 42,35 52,48 37,40 32,56 27,40 12,48 22,35 8,32 22,29 12,16 27,24",
    "fill": "frost_nova-main",
    "stroke": "#0a1e28",
    "strokeWidth": 1.5
   },
   {
    "kind": "circle",
    "cx": 32,
    "cy": 32,
    "r": 8,
    "fill": "frost_nova-accent",
    "stroke": "#0a1e28",
    "strokeWidth": 1.5
   },
   {
    "kind": "circle",
    "cx": 32,
    "cy": 32,
    "r": 3.5,
    "fill": "frost_nova-main",
    "stroke": "#0a1e28",
    "strokeWidth": 1.5
   },
   {
    "kind": "circle",
    "cx": 14,
    "cy": 14,
    "r": 2,
    "fill": "frost_nova-accent",
    "stroke": "#0a1e28",
    "strokeWidth": 1.5
   },
   {
    "kind": "ellipse",
    "cx": 22,
    "cy": 14,
    "rx": 12,
    "ry": 5,
    "fill": "#ffffff",
    "opacity": 0.22,
    "highlight": true,
    "rotate": -18
   }
  ]
 },
 {
  "id": "arcane_bolt",
  "nameKo": "비전 화살",
  "nameEn": "Arcane Bolt",
  "job": "mage",
  "kind": "skill",
  "viewBox": "0 0 64 64",
  "gradients": [
   {
    "id": "arcane_bolt-bg",
    "kind": "linear",
    "x1": 0,
    "y1": 0,
    "x2": 1,
    "y2": 1,
    "stops": [
     {
      "offset": 0,
      "color": "#241238"
     },
     {
      "offset": 0.55,
      "color": "#0d0518"
     },
     {
      "offset": 1,
      "color": "#241238"
     }
    ]
   },
   {
    "id": "arcane_bolt-main",
    "kind": "linear",
    "x1": 0,
    "y1": 0,
    "x2": 1,
    "y2": 1,
    "stops": [
     {
      "offset": 0,
      "color": "#d9b3ff"
     },
     {
      "offset": 0.55,
      "color": "#6d28c9"
     },
     {
      "offset": 1,
      "color": "#d9b3ff"
     }
    ]
   },
   {
    "id": "arcane_bolt-accent",
    "kind": "linear",
    "x1": 0,
    "y1": 0,
    "x2": 1,
    "y2": 1,
    "stops": [
     {
      "offset": 0,
      "color": "#ffffff"
     },
     {
      "offset": 0.55,
      "color": "#a86fe8"
     },
     {
      "offset": 1,
      "color": "#ffffff"
     }
    ]
   }
  ],
  "layers": [
   {
    "kind": "rect",
    "x": 2,
    "y": 2,
    "width": 60,
    "height": 60,
    "rx": 12,
    "fill": "arcane_bolt-bg",
    "stroke": "#180a2a",
    "strokeWidth": 2
   },
   {
    "kind": "polygon",
    "points": "54,6 58,10 54,14 50,10",
    "fill": "arcane_bolt-accent",
    "opacity": 0.9
   },
   {
    "kind": "polygon",
    "points": "36,8 20,36 30,36 26,56 46,27 35,27",
    "fill": "arcane_bolt-main",
    "stroke": "#180a2a",
    "strokeWidth": 1.5
   },
   {
    "kind": "polygon",
    "points": "35,16 27,32 32,32 30,44 40,28 34,28",
    "fill": "arcane_bolt-accent",
    "stroke": "#180a2a",
    "strokeWidth": 1.5
   },
   {
    "kind": "circle",
    "cx": 18,
    "cy": 16,
    "r": 2.5,
    "fill": "arcane_bolt-accent",
    "stroke": "#180a2a",
    "strokeWidth": 1.5
   },
   {
    "kind": "circle",
    "cx": 48,
    "cy": 46,
    "r": 2,
    "fill": "arcane_bolt-main",
    "stroke": "#180a2a",
    "strokeWidth": 1.5
   },
   {
    "kind": "ellipse",
    "cx": 22,
    "cy": 14,
    "rx": 12,
    "ry": 5,
    "fill": "#ffffff",
    "opacity": 0.22,
    "highlight": true,
    "rotate": -18
   }
  ]
 },
 {
  "id": "mana_flow",
  "nameKo": "마나 흐름",
  "nameEn": "Mana Flow",
  "job": "mage",
  "kind": "passive",
  "viewBox": "0 0 64 64",
  "gradients": [
   {
    "id": "mana_flow-bg",
    "kind": "linear",
    "x1": 0,
    "y1": 0,
    "x2": 1,
    "y2": 1,
    "stops": [
     {
      "offset": 0,
      "color": "#12203d"
     },
     {
      "offset": 0.55,
      "color": "#060c1a"
     },
     {
      "offset": 1,
      "color": "#12203d"
     }
    ]
   },
   {
    "id": "mana_flow-main",
    "kind": "linear",
    "x1": 0,
    "y1": 0,
    "x2": 1,
    "y2": 1,
    "stops": [
     {
      "offset": 0,
      "color": "#8fc7ff"
     },
     {
      "offset": 0.55,
      "color": "#2456b8"
     },
     {
      "offset": 1,
      "color": "#8fc7ff"
     }
    ]
   },
   {
    "id": "mana_flow-accent",
    "kind": "linear",
    "x1": 0,
    "y1": 0,
    "x2": 1,
    "y2": 1,
    "stops": [
     {
      "offset": 0,
      "color": "#e3f2ff"
     },
     {
      "offset": 0.55,
      "color": "#4f8fe0"
     },
     {
      "offset": 1,
      "color": "#e3f2ff"
     }
    ]
   }
  ],
  "layers": [
   {
    "kind": "rect",
    "x": 2,
    "y": 2,
    "width": 60,
    "height": 60,
    "rx": 12,
    "fill": "mana_flow-bg",
    "stroke": "#0a1830",
    "strokeWidth": 2
   },
   {
    "kind": "circle",
    "cx": 32,
    "cy": 32,
    "r": 27,
    "fill": "none",
    "stroke": "#e3f2ff",
    "strokeWidth": 1.5,
    "opacity": 0.5
   },
   {
    "kind": "path",
    "d": "M14 26 C24 16 34 36 44 26 C48 22 51 22 54 24 L54 34 C44 44 34 24 24 34 C20 38 16 38 14 36 Z",
    "fill": "mana_flow-main",
    "stroke": "#0a1830",
    "strokeWidth": 1.5
   },
   {
    "kind": "path",
    "d": "M14 40 C24 30 34 50 44 40 C48 36 51 36 54 38 L54 46 C44 56 34 36 24 46 C20 50 16 50 14 48 Z",
    "fill": "mana_flow-accent",
    "stroke": "#0a1830",
    "strokeWidth": 1.5
   },
   {
    "kind": "circle",
    "cx": 32,
    "cy": 18,
    "r": 4,
    "fill": "mana_flow-accent",
    "stroke": "#0a1830",
    "strokeWidth": 1.5
   },
   {
    "kind": "circle",
    "cx": 18,
    "cy": 50,
    "r": 2,
    "fill": "mana_flow-main",
    "stroke": "#0a1830",
    "strokeWidth": 1.5
   },
   {
    "kind": "ellipse",
    "cx": 22,
    "cy": 14,
    "rx": 12,
    "ry": 5,
    "fill": "#ffffff",
    "opacity": 0.22,
    "highlight": true,
    "rotate": -18
   }
  ]
 },
 {
  "id": "backstab",
  "nameKo": "배후 찌르기",
  "nameEn": "Backstab",
  "job": "rogue",
  "kind": "skill",
  "viewBox": "0 0 64 64",
  "gradients": [
   {
    "id": "backstab-bg",
    "kind": "linear",
    "x1": 0,
    "y1": 0,
    "x2": 1,
    "y2": 1,
    "stops": [
     {
      "offset": 0,
      "color": "#1c1c26"
     },
     {
      "offset": 0.55,
      "color": "#0a0a10"
     },
     {
      "offset": 1,
      "color": "#1c1c26"
     }
    ]
   },
   {
    "id": "backstab-main",
    "kind": "linear",
    "x1": 0,
    "y1": 0,
    "x2": 1,
    "y2": 1,
    "stops": [
     {
      "offset": 0,
      "color": "#e8e8f2"
     },
     {
      "offset": 0.55,
      "color": "#6a6a82"
     },
     {
      "offset": 1,
      "color": "#e8e8f2"
     }
    ]
   },
   {
    "id": "backstab-accent",
    "kind": "linear",
    "x1": 0,
    "y1": 0,
    "x2": 1,
    "y2": 1,
    "stops": [
     {
      "offset": 0,
      "color": "#ffd76a"
     },
     {
      "offset": 0.55,
      "color": "#9a9ab2"
     },
     {
      "offset": 1,
      "color": "#ffd76a"
     }
    ]
   }
  ],
  "layers": [
   {
    "kind": "rect",
    "x": 2,
    "y": 2,
    "width": 60,
    "height": 60,
    "rx": 12,
    "fill": "backstab-bg",
    "stroke": "#101018",
    "strokeWidth": 2
   },
   {
    "kind": "polygon",
    "points": "54,6 58,10 54,14 50,10",
    "fill": "backstab-accent",
    "opacity": 0.9
   },
   {
    "kind": "polygon",
    "points": "44,8 50,14 30,38 24,32",
    "fill": "backstab-main",
    "stroke": "#101018",
    "strokeWidth": 1.5
   },
   {
    "kind": "rect",
    "x": 16,
    "y": 38,
    "width": 10,
    "height": 5,
    "rx": 2,
    "rotate": -45,
    "fill": "backstab-accent",
    "stroke": "#101018",
    "strokeWidth": 1.5
   },
   {
    "kind": "polygon",
    "points": "14,52 20,42 24,46 18,54",
    "fill": "backstab-accent",
    "stroke": "#101018",
    "strokeWidth": 1.5
   },
   {
    "kind": "path",
    "d": "M12 20 C18 14 26 12 32 14",
    "fill": "none",
    "stroke": "#ffd76a",
    "strokeWidth": 2.5
   },
   {
    "kind": "ellipse",
    "cx": 22,
    "cy": 14,
    "rx": 12,
    "ry": 5,
    "fill": "#ffffff",
    "opacity": 0.22,
    "highlight": true,
    "rotate": -18
   }
  ]
 },
 {
  "id": "venom_strike",
  "nameKo": "맹독 일격",
  "nameEn": "Venom Strike",
  "job": "rogue",
  "kind": "skill",
  "viewBox": "0 0 64 64",
  "gradients": [
   {
    "id": "venom_strike-bg",
    "kind": "linear",
    "x1": 0,
    "y1": 0,
    "x2": 1,
    "y2": 1,
    "stops": [
     {
      "offset": 0,
      "color": "#14260f"
     },
     {
      "offset": 0.55,
      "color": "#060f04"
     },
     {
      "offset": 1,
      "color": "#14260f"
     }
    ]
   },
   {
    "id": "venom_strike-main",
    "kind": "linear",
    "x1": 0,
    "y1": 0,
    "x2": 1,
    "y2": 1,
    "stops": [
     {
      "offset": 0,
      "color": "#b8f27a"
     },
     {
      "offset": 0.55,
      "color": "#3f8f1e"
     },
     {
      "offset": 1,
      "color": "#b8f27a"
     }
    ]
   },
   {
    "id": "venom_strike-accent",
    "kind": "linear",
    "x1": 0,
    "y1": 0,
    "x2": 1,
    "y2": 1,
    "stops": [
     {
      "offset": 0,
      "color": "#f2ffd9"
     },
     {
      "offset": 0.55,
      "color": "#74c93a"
     },
     {
      "offset": 1,
      "color": "#f2ffd9"
     }
    ]
   }
  ],
  "layers": [
   {
    "kind": "rect",
    "x": 2,
    "y": 2,
    "width": 60,
    "height": 60,
    "rx": 12,
    "fill": "venom_strike-bg",
    "stroke": "#0e1c08",
    "strokeWidth": 2
   },
   {
    "kind": "polygon",
    "points": "54,6 58,10 54,14 50,10",
    "fill": "venom_strike-accent",
    "opacity": 0.9
   },
   {
    "kind": "path",
    "d": "M32 10 C32 10 16 30 16 41 C16 50 23 56 32 56 C41 56 48 50 48 41 C48 30 32 10 32 10 Z",
    "fill": "venom_strike-main",
    "stroke": "#0e1c08",
    "strokeWidth": 1.5
   },
   {
    "kind": "path",
    "d": "M32 24 C32 24 24 35 24 41 C24 47 28 51 32 51 C36 51 40 47 40 41 C40 35 32 24 32 24 Z",
    "fill": "venom_strike-accent",
    "stroke": "#0e1c08",
    "strokeWidth": 1.5
   },
   {
    "kind": "circle",
    "cx": 27,
    "cy": 40,
    "r": 3,
    "fill": "venom_strike-main",
    "stroke": "#0e1c08",
    "strokeWidth": 1.5
   },
   {
    "kind": "circle",
    "cx": 38,
    "cy": 46,
    "r": 2,
    "fill": "venom_strike-accent",
    "stroke": "#0e1c08",
    "strokeWidth": 1.5
   },
   {
    "kind": "ellipse",
    "cx": 22,
    "cy": 14,
    "rx": 12,
    "ry": 5,
    "fill": "#ffffff",
    "opacity": 0.22,
    "highlight": true,
    "rotate": -18
   }
  ]
 },
 {
  "id": "shadow_step",
  "nameKo": "그림자 이동",
  "nameEn": "Shadow Step",
  "job": "rogue",
  "kind": "skill",
  "viewBox": "0 0 64 64",
  "gradients": [
   {
    "id": "shadow_step-bg",
    "kind": "linear",
    "x1": 0,
    "y1": 0,
    "x2": 1,
    "y2": 1,
    "stops": [
     {
      "offset": 0,
      "color": "#1a1230"
     },
     {
      "offset": 0.55,
      "color": "#090614"
     },
     {
      "offset": 1,
      "color": "#1a1230"
     }
    ]
   },
   {
    "id": "shadow_step-main",
    "kind": "linear",
    "x1": 0,
    "y1": 0,
    "x2": 1,
    "y2": 1,
    "stops": [
     {
      "offset": 0,
      "color": "#b9a8e8"
     },
     {
      "offset": 0.55,
      "color": "#4a3482"
     },
     {
      "offset": 1,
      "color": "#b9a8e8"
     }
    ]
   },
   {
    "id": "shadow_step-accent",
    "kind": "linear",
    "x1": 0,
    "y1": 0,
    "x2": 1,
    "y2": 1,
    "stops": [
     {
      "offset": 0,
      "color": "#e8e0ff"
     },
     {
      "offset": 0.55,
      "color": "#7a5fc0"
     },
     {
      "offset": 1,
      "color": "#e8e0ff"
     }
    ]
   }
  ],
  "layers": [
   {
    "kind": "rect",
    "x": 2,
    "y": 2,
    "width": 60,
    "height": 60,
    "rx": 12,
    "fill": "shadow_step-bg",
    "stroke": "#120c22",
    "strokeWidth": 2
   },
   {
    "kind": "polygon",
    "points": "54,6 58,10 54,14 50,10",
    "fill": "shadow_step-accent",
    "opacity": 0.9
   },
   {
    "kind": "ellipse",
    "cx": 26,
    "cy": 34,
    "rx": 10,
    "ry": 16,
    "fill": "shadow_step-main",
    "stroke": "#120c22",
    "strokeWidth": 1.5
   },
   {
    "kind": "ellipse",
    "cx": 40,
    "cy": 30,
    "rx": 8,
    "ry": 13,
    "opacity": 0.55,
    "fill": "shadow_step-accent",
    "stroke": "#120c22",
    "strokeWidth": 1.5
   },
   {
    "kind": "circle",
    "cx": 26,
    "cy": 16,
    "r": 6,
    "fill": "shadow_step-main",
    "stroke": "#120c22",
    "strokeWidth": 1.5
   },
   {
    "kind": "path",
    "d": "M10 52 H54",
    "fill": "none",
    "stroke": "#7a5fc0",
    "strokeWidth": 3
   },
   {
    "kind": "ellipse",
    "cx": 22,
    "cy": 14,
    "rx": 12,
    "ry": 5,
    "fill": "#ffffff",
    "opacity": 0.22,
    "highlight": true,
    "rotate": -18
   }
  ]
 },
 {
  "id": "keen_eye",
  "nameKo": "예리한 눈",
  "nameEn": "Keen Eye",
  "job": "rogue",
  "kind": "passive",
  "viewBox": "0 0 64 64",
  "gradients": [
   {
    "id": "keen_eye-bg",
    "kind": "linear",
    "x1": 0,
    "y1": 0,
    "x2": 1,
    "y2": 1,
    "stops": [
     {
      "offset": 0,
      "color": "#26200f"
     },
     {
      "offset": 0.55,
      "color": "#100c04"
     },
     {
      "offset": 1,
      "color": "#26200f"
     }
    ]
   },
   {
    "id": "keen_eye-main",
    "kind": "linear",
    "x1": 0,
    "y1": 0,
    "x2": 1,
    "y2": 1,
    "stops": [
     {
      "offset": 0,
      "color": "#ffe08a"
     },
     {
      "offset": 0.55,
      "color": "#a87c14"
     },
     {
      "offset": 1,
      "color": "#ffe08a"
     }
    ]
   },
   {
    "id": "keen_eye-accent",
    "kind": "linear",
    "x1": 0,
    "y1": 0,
    "x2": 1,
    "y2": 1,
    "stops": [
     {
      "offset": 0,
      "color": "#fff8dc"
     },
     {
      "offset": 0.55,
      "color": "#d9ae3a"
     },
     {
      "offset": 1,
      "color": "#fff8dc"
     }
    ]
   }
  ],
  "layers": [
   {
    "kind": "rect",
    "x": 2,
    "y": 2,
    "width": 60,
    "height": 60,
    "rx": 12,
    "fill": "keen_eye-bg",
    "stroke": "#1c1608",
    "strokeWidth": 2
   },
   {
    "kind": "circle",
    "cx": 32,
    "cy": 32,
    "r": 27,
    "fill": "none",
    "stroke": "#fff8dc",
    "strokeWidth": 1.5,
    "opacity": 0.5
   },
   {
    "kind": "path",
    "d": "M8 32 C18 18 46 18 56 32 C46 46 18 46 8 32 Z",
    "fill": "keen_eye-main",
    "stroke": "#1c1608",
    "strokeWidth": 1.5
   },
   {
    "kind": "circle",
    "cx": 32,
    "cy": 32,
    "r": 10,
    "fill": "keen_eye-accent",
    "stroke": "#1c1608",
    "strokeWidth": 1.5
   },
   {
    "kind": "circle",
    "cx": 32,
    "cy": 32,
    "r": 4.5,
    "fill": "#1c1608",
    "stroke": "#1c1608",
    "strokeWidth": 1.5
   },
   {
    "kind": "circle",
    "cx": 35,
    "cy": 29,
    "r": 1.8,
    "fill": "keen_eye-accent",
    "stroke": "#1c1608",
    "strokeWidth": 1.5
   },
   {
    "kind": "ellipse",
    "cx": 22,
    "cy": 14,
    "rx": 12,
    "ry": 5,
    "fill": "#ffffff",
    "opacity": 0.22,
    "highlight": true,
    "rotate": -18
   }
  ]
 },
 {
  "id": "aimed_shot",
  "nameKo": "조준 사격",
  "nameEn": "Aimed Shot",
  "job": "ranger",
  "kind": "skill",
  "viewBox": "0 0 64 64",
  "gradients": [
   {
    "id": "aimed_shot-bg",
    "kind": "linear",
    "x1": 0,
    "y1": 0,
    "x2": 1,
    "y2": 1,
    "stops": [
     {
      "offset": 0,
      "color": "#1e2b14"
     },
     {
      "offset": 0.55,
      "color": "#0b1206"
     },
     {
      "offset": 1,
      "color": "#1e2b14"
     }
    ]
   },
   {
    "id": "aimed_shot-main",
    "kind": "linear",
    "x1": 0,
    "y1": 0,
    "x2": 1,
    "y2": 1,
    "stops": [
     {
      "offset": 0,
      "color": "#d8f2a8"
     },
     {
      "offset": 0.55,
      "color": "#5c8f2a"
     },
     {
      "offset": 1,
      "color": "#d8f2a8"
     }
    ]
   },
   {
    "id": "aimed_shot-accent",
    "kind": "linear",
    "x1": 0,
    "y1": 0,
    "x2": 1,
    "y2": 1,
    "stops": [
     {
      "offset": 0,
      "color": "#ffffff"
     },
     {
      "offset": 0.55,
      "color": "#93c95c"
     },
     {
      "offset": 1,
      "color": "#ffffff"
     }
    ]
   }
  ],
  "layers": [
   {
    "kind": "rect",
    "x": 2,
    "y": 2,
    "width": 60,
    "height": 60,
    "rx": 12,
    "fill": "aimed_shot-bg",
    "stroke": "#14200c",
    "strokeWidth": 2
   },
   {
    "kind": "polygon",
    "points": "54,6 58,10 54,14 50,10",
    "fill": "aimed_shot-accent",
    "opacity": 0.9
   },
   {
    "kind": "circle",
    "cx": 32,
    "cy": 32,
    "r": 17,
    "fill": "none",
    "stroke": "#d8f2a8",
    "strokeWidth": 3
   },
   {
    "kind": "circle",
    "cx": 32,
    "cy": 32,
    "r": 9,
    "fill": "none",
    "stroke": "#93c95c",
    "strokeWidth": 2.5
   },
   {
    "kind": "polygon",
    "points": "32,10 36,24 32,21 28,24",
    "fill": "aimed_shot-accent",
    "stroke": "#14200c",
    "strokeWidth": 1.5
   },
   {
    "kind": "rect",
    "x": 30.5,
    "y": 20,
    "width": 3,
    "height": 26,
    "rx": 1,
    "fill": "aimed_shot-main",
    "stroke": "#14200c",
    "strokeWidth": 1.5
   },
   {
    "kind": "circle",
    "cx": 32,
    "cy": 32,
    "r": 3,
    "fill": "aimed_shot-accent",
    "stroke": "#14200c",
    "strokeWidth": 1.5
   },
   {
    "kind": "ellipse",
    "cx": 22,
    "cy": 14,
    "rx": 12,
    "ry": 5,
    "fill": "#ffffff",
    "opacity": 0.22,
    "highlight": true,
    "rotate": -18
   }
  ]
 },
 {
  "id": "multishot",
  "nameKo": "다중 사격",
  "nameEn": "Multishot",
  "job": "ranger",
  "kind": "skill",
  "viewBox": "0 0 64 64",
  "gradients": [
   {
    "id": "multishot-bg",
    "kind": "linear",
    "x1": 0,
    "y1": 0,
    "x2": 1,
    "y2": 1,
    "stops": [
     {
      "offset": 0,
      "color": "#14261e"
     },
     {
      "offset": 0.55,
      "color": "#060f0b"
     },
     {
      "offset": 1,
      "color": "#14261e"
     }
    ]
   },
   {
    "id": "multishot-main",
    "kind": "linear",
    "x1": 0,
    "y1": 0,
    "x2": 1,
    "y2": 1,
    "stops": [
     {
      "offset": 0,
      "color": "#a8e8c9"
     },
     {
      "offset": 0.55,
      "color": "#2a8f66"
     },
     {
      "offset": 1,
      "color": "#a8e8c9"
     }
    ]
   },
   {
    "id": "multishot-accent",
    "kind": "linear",
    "x1": 0,
    "y1": 0,
    "x2": 1,
    "y2": 1,
    "stops": [
     {
      "offset": 0,
      "color": "#eafff4"
     },
     {
      "offset": 0.55,
      "color": "#5cc993"
     },
     {
      "offset": 1,
      "color": "#eafff4"
     }
    ]
   }
  ],
  "layers": [
   {
    "kind": "rect",
    "x": 2,
    "y": 2,
    "width": 60,
    "height": 60,
    "rx": 12,
    "fill": "multishot-bg",
    "stroke": "#0c1c14",
    "strokeWidth": 2
   },
   {
    "kind": "polygon",
    "points": "54,6 58,10 54,14 50,10",
    "fill": "multishot-accent",
    "opacity": 0.9
   },
   {
    "kind": "polygon",
    "points": "14,12 19,20 15,20 17,44 13,44 13,20 10,20",
    "fill": "multishot-main",
    "stroke": "#0c1c14",
    "strokeWidth": 1.5
   },
   {
    "kind": "polygon",
    "points": "32,8 37,17 33,17 34,46 30,46 30,17 27,17",
    "fill": "multishot-accent",
    "stroke": "#0c1c14",
    "strokeWidth": 1.5
   },
   {
    "kind": "polygon",
    "points": "50,12 54,20 51,20 51,44 47,44 49,20 45,20",
    "fill": "multishot-main",
    "stroke": "#0c1c14",
    "strokeWidth": 1.5
   },
   {
    "kind": "path",
    "d": "M10 52 C22 46 42 46 54 52",
    "fill": "none",
    "stroke": "#5cc993",
    "strokeWidth": 3
   },
   {
    "kind": "ellipse",
    "cx": 22,
    "cy": 14,
    "rx": 12,
    "ry": 5,
    "fill": "#ffffff",
    "opacity": 0.22,
    "highlight": true,
    "rotate": -18
   }
  ]
 },
 {
  "id": "snare_trap",
  "nameKo": "올가미 덫",
  "nameEn": "Snare Trap",
  "job": "ranger",
  "kind": "skill",
  "viewBox": "0 0 64 64",
  "gradients": [
   {
    "id": "snare_trap-bg",
    "kind": "linear",
    "x1": 0,
    "y1": 0,
    "x2": 1,
    "y2": 1,
    "stops": [
     {
      "offset": 0,
      "color": "#2b2114"
     },
     {
      "offset": 0.55,
      "color": "#120d06"
     },
     {
      "offset": 1,
      "color": "#2b2114"
     }
    ]
   },
   {
    "id": "snare_trap-main",
    "kind": "linear",
    "x1": 0,
    "y1": 0,
    "x2": 1,
    "y2": 1,
    "stops": [
     {
      "offset": 0,
      "color": "#e8c98a"
     },
     {
      "offset": 0.55,
      "color": "#8f6428"
     },
     {
      "offset": 1,
      "color": "#e8c98a"
     }
    ]
   },
   {
    "id": "snare_trap-accent",
    "kind": "linear",
    "x1": 0,
    "y1": 0,
    "x2": 1,
    "y2": 1,
    "stops": [
     {
      "offset": 0,
      "color": "#fff3d9"
     },
     {
      "offset": 0.55,
      "color": "#c29a4f"
     },
     {
      "offset": 1,
      "color": "#fff3d9"
     }
    ]
   }
  ],
  "layers": [
   {
    "kind": "rect",
    "x": 2,
    "y": 2,
    "width": 60,
    "height": 60,
    "rx": 12,
    "fill": "snare_trap-bg",
    "stroke": "#1e160c",
    "strokeWidth": 2
   },
   {
    "kind": "polygon",
    "points": "54,6 58,10 54,14 50,10",
    "fill": "snare_trap-accent",
    "opacity": 0.9
   },
   {
    "kind": "ellipse",
    "cx": 32,
    "cy": 42,
    "rx": 19,
    "ry": 8,
    "fill": "none",
    "stroke": "#e8c98a",
    "strokeWidth": 3.5
   },
   {
    "kind": "path",
    "d": "M32 34 C32 24 40 18 47 20",
    "fill": "none",
    "stroke": "#c29a4f",
    "strokeWidth": 3
   },
   {
    "kind": "polygon",
    "points": "47,12 52,20 44,22",
    "fill": "snare_trap-accent",
    "stroke": "#1e160c",
    "strokeWidth": 1.5
   },
   {
    "kind": "polygon",
    "points": "18,42 24,34 27,42",
    "fill": "snare_trap-main",
    "stroke": "#1e160c",
    "strokeWidth": 1.5
   },
   {
    "kind": "polygon",
    "points": "38,42 43,34 47,42",
    "fill": "snare_trap-main",
    "stroke": "#1e160c",
    "strokeWidth": 1.5
   },
   {
    "kind": "ellipse",
    "cx": 22,
    "cy": 14,
    "rx": 12,
    "ry": 5,
    "fill": "#ffffff",
    "opacity": 0.22,
    "highlight": true,
    "rotate": -18
   }
  ]
 },
 {
  "id": "eagle_eye",
  "nameKo": "매의 눈",
  "nameEn": "Eagle Eye",
  "job": "ranger",
  "kind": "passive",
  "viewBox": "0 0 64 64",
  "gradients": [
   {
    "id": "eagle_eye-bg",
    "kind": "linear",
    "x1": 0,
    "y1": 0,
    "x2": 1,
    "y2": 1,
    "stops": [
     {
      "offset": 0,
      "color": "#2b1a0f"
     },
     {
      "offset": 0.55,
      "color": "#120a04"
     },
     {
      "offset": 1,
      "color": "#2b1a0f"
     }
    ]
   },
   {
    "id": "eagle_eye-main",
    "kind": "linear",
    "x1": 0,
    "y1": 0,
    "x2": 1,
    "y2": 1,
    "stops": [
     {
      "offset": 0,
      "color": "#ffc98a"
     },
     {
      "offset": 0.55,
      "color": "#a85c14"
     },
     {
      "offset": 1,
      "color": "#ffc98a"
     }
    ]
   },
   {
    "id": "eagle_eye-accent",
    "kind": "linear",
    "x1": 0,
    "y1": 0,
    "x2": 1,
    "y2": 1,
    "stops": [
     {
      "offset": 0,
      "color": "#fff0dc"
     },
     {
      "offset": 0.55,
      "color": "#e08f3a"
     },
     {
      "offset": 1,
      "color": "#fff0dc"
     }
    ]
   }
  ],
  "layers": [
   {
    "kind": "rect",
    "x": 2,
    "y": 2,
    "width": 60,
    "height": 60,
    "rx": 12,
    "fill": "eagle_eye-bg",
    "stroke": "#1e1208",
    "strokeWidth": 2
   },
   {
    "kind": "circle",
    "cx": 32,
    "cy": 32,
    "r": 27,
    "fill": "none",
    "stroke": "#fff0dc",
    "strokeWidth": 1.5,
    "opacity": 0.5
   },
   {
    "kind": "path",
    "d": "M10 28 C20 14 34 10 46 14 L56 22 L45 25 C47 34 42 44 33 48 C24 52 14 47 11 38 C16 40 20 39 23 36 C16 35 11 32 10 28 Z",
    "fill": "eagle_eye-main",
    "stroke": "#1e1208",
    "strokeWidth": 1.5
   },
   {
    "kind": "circle",
    "cx": 36,
    "cy": 25,
    "r": 4,
    "fill": "eagle_eye-accent",
    "stroke": "#1e1208",
    "strokeWidth": 1.5
   },
   {
    "kind": "circle",
    "cx": 36,
    "cy": 25,
    "r": 1.8,
    "fill": "#1e1208",
    "stroke": "#1e1208",
    "strokeWidth": 1.5
   },
   {
    "kind": "path",
    "d": "M18 50 C26 44 38 44 46 50",
    "fill": "none",
    "stroke": "#e08f3a",
    "strokeWidth": 2.5
   },
   {
    "kind": "ellipse",
    "cx": 22,
    "cy": 14,
    "rx": 12,
    "ry": 5,
    "fill": "#ffffff",
    "opacity": 0.22,
    "highlight": true,
    "rotate": -18
   }
  ]
 }
]);

export const SKILL_ICON_IDS = Object.freeze(SKILL_ICONS_HD_V44.map((icon) => icon.id));
