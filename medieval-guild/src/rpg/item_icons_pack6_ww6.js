// WW6 — relic / crafting-material / legendary-accessory SVG icon pack (30).
// Pure ES module: no DOM, no Math.random. Registry-checked, fail-closed:
// unknown id/category/grade/motif never falls back to a guessed icon.
// Palettes/names are presentation hypotheses until main-game integration
// and real-device render are verified.

export const VERIFICATION_LEVELS = Object.freeze({
  moduleData: 'verified-by-qa',
  browserRender: 'unverified',
  mainIntegration: 'unverified',
  realDevice: 'unverified',
});

export const ICON_CATEGORIES = Object.freeze(['relic', 'material', 'legendary_accessory']);
export const REQUIRED_PER_CATEGORY = 10;
export const REQUIRED_TOTAL = 30;

export const ICON_GRADES = Object.freeze([
  'common', 'uncommon', 'rare', 'epic', 'legendary', 'mythic',
]);

// Grade bands per category: legendary accessories may not be low grade,
// materials may not claim legendary/mythic, relics are epic or above.
export const GRADES_BY_CATEGORY = Object.freeze({
  relic: Object.freeze(['epic', 'legendary', 'mythic']),
  material: Object.freeze(['common', 'uncommon', 'rare', 'epic']),
  legendary_accessory: Object.freeze(['legendary', 'mythic']),
});

export const GRADE_STYLES = Object.freeze({
  common: Object.freeze({ frame: '#8a8f98', glow: '#3a3f47', glowOpacity: 0.16 }),
  uncommon: Object.freeze({ frame: '#4caf6d', glow: '#1d5c33', glowOpacity: 0.28 }),
  rare: Object.freeze({ frame: '#3f8cff', glow: '#173f7a', glowOpacity: 0.36 }),
  epic: Object.freeze({ frame: '#a259e6', glow: '#4a1f7a', glowOpacity: 0.44 }),
  legendary: Object.freeze({ frame: '#f0a832', glow: '#7a4a08', glowOpacity: 0.54 }),
  mythic: Object.freeze({ frame: '#ff4d6d', glow: '#7a1030', glowOpacity: 0.64 }),
});

const item = (id, category, grade, nameKo, motif, metal, accent) =>
  Object.freeze({ id, category, grade, nameKo, motif, metal, accent });

export const ITEMS = Object.freeze([
  // Relics (10)
  item('relic_salt_crown', 'relic', 'mythic', '소금 왕관', 'crown', '#d8c690', '#fff3d6'),
  item('relic_abyss_chalice', 'relic', 'legendary', '심연의 성배', 'chalice', '#7a6a9e', '#c9b8ff'),
  item('relic_blood_seal', 'relic', 'legendary', '피의 인장', 'seal', '#8e3b3b', '#ff8a7a'),
  item('relic_goddess_tear', 'relic', 'mythic', '여신의 눈물', 'teardrop', '#9fd8e8', '#e8fbff'),
  item('relic_storm_horn', 'relic', 'epic', '폭풍의 뿔피리', 'horn', '#b8a888', '#ffe1a3'),
  item('relic_shadow_lantern', 'relic', 'epic', '그림자 등불', 'lantern', '#4a4a5e', '#b39dff'),
  item('relic_sun_disc', 'relic', 'legendary', '태양 원반', 'disc', '#e0a83c', '#fff0b3'),
  item('relic_moon_mirror', 'relic', 'epic', '달의 거울', 'mirror', '#a8b8c8', '#e6f2ff'),
  item('relic_dragon_heart', 'relic', 'mythic', '용의 심장', 'heart', '#a83232', '#ffb3a3'),
  item('relic_world_key', 'relic', 'legendary', '세계의 열쇠', 'key', '#c8a84c', '#ffe9a8'),
  // Crafting materials (10)
  item('mat_black_salt', 'material', 'rare', '검은 소금', 'crystals', '#3c3c46', '#9a9ab0'),
  item('mat_mithril_ore', 'material', 'epic', '미스릴 광석', 'ore', '#b8c8d8', '#eaf6ff'),
  item('mat_dragon_scale', 'material', 'epic', '용 비늘', 'scale', '#3f7a5c', '#a7e8c3'),
  item('mat_spirit_wood', 'material', 'rare', '정령목', 'log', '#7a5c3c', '#d8b98a'),
  item('mat_star_dust', 'material', 'rare', '별가루', 'dust', '#8a7ab8', '#e6dcff'),
  item('mat_iron_ingot', 'material', 'common', '철괴', 'ingot', '#8a8f98', '#d5dae2'),
  item('mat_leather_roll', 'material', 'common', '가죽 두루마리', 'roll', '#9a6a44', '#e0b98a'),
  item('mat_silk_thread', 'material', 'uncommon', '비단실', 'spool', '#c8b8d8', '#f2eaff'),
  item('mat_fire_essence', 'material', 'rare', '화염 정수', 'flame', '#c85a28', '#ffc98a'),
  item('mat_frost_shard', 'material', 'uncommon', '서리 파편', 'shard', '#7ab8d8', '#e0f6ff'),
  // Legendary accessories (10)
  item('acc_salt_king_ring', 'legendary_accessory', 'mythic', '소금왕의 반지', 'ring', '#d8b84c', '#fff0b3'),
  item('acc_abyss_amulet', 'legendary_accessory', 'legendary', '심연의 목걸이', 'amulet', '#5c4a8e', '#c9b8ff'),
  item('acc_storm_earring', 'legendary_accessory', 'legendary', '폭풍 귀걸이', 'earring', '#4c8ec8', '#bfe6ff'),
  item('acc_blood_brooch', 'legendary_accessory', 'legendary', '피의 브로치', 'brooch', '#8e2f3c', '#ff9aa8'),
  item('acc_goddess_circlet', 'legendary_accessory', 'mythic', '여신의 서클릿', 'circlet', '#e8d8a8', '#fffbe8'),
  item('acc_shadow_bracelet', 'legendary_accessory', 'legendary', '그림자 팔찌', 'bracelet', '#3c3c52', '#a89ae8'),
  item('acc_sun_pendant', 'legendary_accessory', 'legendary', '태양 펜던트', 'pendant', '#e09a2c', '#ffe9a8'),
  item('acc_moon_anklet', 'legendary_accessory', 'legendary', '달의 발찌', 'anklet', '#a8bcd8', '#eaf4ff'),
  item('acc_dragon_clasp', 'legendary_accessory', 'mythic', '용의 걸쇠', 'clasp', '#7a3c2c', '#ffb98a'),
  item('acc_world_signet', 'legendary_accessory', 'legendary', '세계의 인장반지', 'signet', '#b8923c', '#ffe9b8'),
]);

export const MOTIFS = Object.freeze([...new Set(ITEMS.map((i) => i.motif))]);

const CATEGORY_SET = new Set(ICON_CATEGORIES);
const GRADE_SET = new Set(ICON_GRADES);
const MOTIF_SET = new Set(MOTIFS);
const BY_ID = new Map(ITEMS.map((i) => [i.id, i]));
const HEX = /^#[0-9a-f]{6}$/;
const ID_RE = /^[a-z][a-z0-9_]{2,47}$/;
let callCounter = 0;

function isPlainRecord(v) {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

// Descriptor snapshot: never executes getters/accessors.
function snapshotRecord(value, allowedKeys, label, errors) {
  if (!isPlainRecord(value)) { errors.push(`${label}:not-object`); return null; }
  const out = {};
  for (const key of Object.keys(value)) {
    if (!allowedKeys.includes(key)) { errors.push(`${label}:unknown-key:${key}`); continue; }
    const desc = Object.getOwnPropertyDescriptor(value, key);
    if (!desc || !('value' in desc)) { errors.push(`${label}:accessor:${key}`); continue; }
    out[key] = desc.value;
  }
  return out;
}

const ITEM_KEYS = ['id', 'category', 'grade', 'nameKo', 'motif', 'metal', 'accent'];

export function validateItem(value) {
  const errors = [];
  const it = snapshotRecord(value, ITEM_KEYS, 'item', errors);
  if (!it) return { ok: false, errors };
  for (const k of ITEM_KEYS) if (!(k in it)) errors.push(`item:missing:${k}`);
  if (typeof it.id !== 'string' || !ID_RE.test(it.id)) errors.push('item:id');
  if (typeof it.category !== 'string' || !CATEGORY_SET.has(it.category)) {
    errors.push('item:category');
  } else if (typeof it.grade !== 'string' || !GRADE_SET.has(it.grade)) {
    errors.push('item:grade');
  } else if (!GRADES_BY_CATEGORY[it.category].includes(it.grade)) {
    errors.push('item:grade-band');
  }
  if (typeof it.nameKo !== 'string' || it.nameKo.trim().length < 2 || it.nameKo.length > 24
      || !/[가-힣]/.test(it.nameKo)) errors.push('item:nameKo');
  if (typeof it.motif !== 'string' || !MOTIF_SET.has(it.motif)) errors.push('item:motif');
  if (typeof it.metal !== 'string' || !HEX.test(it.metal)) errors.push('item:metal');
  if (typeof it.accent !== 'string' || !HEX.test(it.accent)) errors.push('item:accent');
  if (typeof it.metal === 'string' && it.metal === it.accent) errors.push('item:palette-same');
  return { ok: errors.length === 0, errors };
}

export function validateCatalog(catalog = ITEMS) {
  const errors = [];
  if (!Array.isArray(catalog)) return { ok: false, errors: ['catalog:not-array'] };
  // Reject sparse arrays / accessor slots without executing getters.
  for (let i = 0; i < catalog.length; i++) {
    const desc = Object.getOwnPropertyDescriptor(catalog, String(i));
    if (!desc) { errors.push(`catalog:sparse:${i}`); continue; }
    if (!('value' in desc)) errors.push(`catalog:accessor:${i}`);
  }
  if (catalog.length !== REQUIRED_TOTAL) errors.push(`catalog:total:${catalog.length}`);
  const seen = new Set();
  const counts = { relic: 0, material: 0, legendary_accessory: 0 };
  const motifs = new Set();
  for (let i = 0; i < catalog.length; i++) {
    const desc = Object.getOwnPropertyDescriptor(catalog, String(i));
    if (!desc || !('value' in desc)) continue; // sparse/accessor already flagged
    const entry = desc.value;
    const v = validateItem(entry);
    if (!v.ok) { errors.push(...v.errors); continue; }
    if (seen.has(entry.id)) errors.push(`catalog:duplicate-id:${entry.id}`);
    seen.add(entry.id);
    counts[entry.category] += 1;
    if (motifs.has(entry.motif)) errors.push(`catalog:duplicate-motif:${entry.motif}`);
    motifs.add(entry.motif);
  }
  for (const c of ICON_CATEGORIES) {
    if (counts[c] !== REQUIRED_PER_CATEGORY) errors.push(`catalog:count:${c}:${counts[c]}`);
  }
  return { ok: errors.length === 0, errors, counts };
}

export function getItem(id) {
  if (typeof id !== 'string') return null;
  return BY_ID.get(id) ?? null;
}

export function listItems(filter) {
  if (filter === undefined) return [...ITEMS];
  const errors = [];
  const f = snapshotRecord(filter, ['category', 'grade'], 'filter', errors);
  if (!f || errors.length) return null;
  if ('category' in f && !CATEGORY_SET.has(f.category)) return null;
  if ('grade' in f && !GRADE_SET.has(f.grade)) return null;
  return ITEMS.filter((i) =>
    (!('category' in f) || i.category === f.category) &&
    (!('grade' in f) || i.grade === f.grade));
}

// One distinct silhouette per motif (30). m = metal gradient url, a = accent.
const SHAPES = {
  crown: (m, a) => `<path d="M12 48 L16 22 L26 36 L32 16 L38 36 L48 22 L52 48 Z" fill="${m}"/><rect x="12" y="48" width="40" height="6" rx="2" fill="${a}"/><circle cx="32" cy="40" r="4" fill="${a}"/>`,
  chalice: (m, a) => `<path d="M18 12 H46 Q46 32 32 34 Q18 32 18 12 Z" fill="${m}"/><rect x="29" y="34" width="6" height="10" fill="${m}"/><rect x="20" y="44" width="24" height="5" rx="2" fill="${a}"/><circle cx="32" cy="22" r="5" fill="${a}"/>`,
  seal: (m, a) => `<circle cx="32" cy="32" r="19" fill="${m}"/><circle cx="32" cy="32" r="12" fill="none" stroke="${a}" stroke-width="3"/><path d="M32 24 L36 32 L32 40 L28 32 Z" fill="${a}"/>`,
  teardrop: (m, a) => `<path d="M32 8 Q50 34 50 42 a18 15 0 0 1 -36 0 Q14 34 32 8 Z" fill="${m}"/><ellipse cx="25" cy="40" rx="5" ry="8" fill="${a}"/>`,
  horn: (m, a) => `<path d="M14 44 Q16 20 44 12 L50 22 Q28 28 24 48 Z" fill="${m}"/><path d="M20 34 Q30 26 42 22" stroke="${a}" stroke-width="4" fill="none"/>`,
  lantern: (m, a) => `<rect x="20" y="16" width="24" height="34" rx="4" fill="${m}"/><rect x="25" y="22" width="14" height="22" rx="3" fill="${a}"/><rect x="26" y="8" width="12" height="6" rx="2" fill="${m}"/><rect x="22" y="50" width="20" height="5" rx="2" fill="${m}"/>`,
  disc: (m, a) => `<circle cx="32" cy="32" r="15" fill="${m}"/><g stroke="${a}" stroke-width="4"><path d="M32 6 V14 M32 50 V58 M6 32 H14 M50 32 H58 M14 14 L20 20 M44 44 L50 50 M50 14 L44 20 M20 44 L14 50"/></g><circle cx="32" cy="32" r="6" fill="${a}"/>`,
  mirror: (m, a) => `<ellipse cx="32" cy="28" rx="16" ry="20" fill="${m}"/><ellipse cx="32" cy="28" rx="11" ry="15" fill="${a}"/><rect x="28" y="47" width="8" height="10" rx="3" fill="${m}"/>`,
  heart: (m, a) => `<path d="M32 54 Q10 38 12 24 a11 11 0 0 1 20 -4 a11 11 0 0 1 20 4 Q54 38 32 54 Z" fill="${m}"/><path d="M22 24 Q26 18 32 22" stroke="${a}" stroke-width="4" fill="none"/>`,
  key: (m, a) => `<circle cx="22" cy="22" r="11" fill="none" stroke="${m}" stroke-width="7"/><path d="M30 30 L52 52 M44 44 L52 38 M38 38 L46 32" stroke="${a}" stroke-width="6"/>`,
  crystals: (m, a) => `<path d="M22 54 L26 24 L34 54 Z" fill="${m}"/><path d="M34 54 L42 16 L50 54 Z" fill="${a}"/><path d="M10 54 L16 34 L24 54 Z" fill="${m}"/>`,
  ore: (m, a) => `<path d="M12 44 L20 22 L38 14 L52 28 L48 48 L24 52 Z" fill="${m}"/><path d="M24 34 L32 24 L40 34 L32 44 Z" fill="${a}"/>`,
  scale: (m, a) => `<path d="M32 8 Q54 26 50 44 Q40 58 32 58 Q24 58 14 44 Q10 26 32 8 Z" fill="${m}"/><path d="M32 16 V52 M20 30 Q32 38 44 30" stroke="${a}" stroke-width="3" fill="none"/>`,
  log: (m, a) => `<rect x="12" y="24" width="36" height="18" rx="9" fill="${m}"/><circle cx="48" cy="33" r="9" fill="${a}"/><circle cx="48" cy="33" r="4" fill="${m}"/><path d="M20 20 Q24 12 30 16" stroke="${a}" stroke-width="4" fill="none"/>`,
  dust: (m, a) => `<g fill="${a}"><circle cx="20" cy="20" r="4"/><circle cx="36" cy="14" r="3"/><circle cx="46" cy="28" r="4"/><circle cx="28" cy="34" r="3"/><circle cx="42" cy="44" r="3"/></g><path d="M14 52 Q32 42 50 52 L46 58 H18 Z" fill="${m}"/>`,
  ingot: (m, a) => `<path d="M16 46 L22 30 H42 L48 46 Z" fill="${m}"/><path d="M22 30 H42 L46 38 H18 Z" fill="${a}"/>`,
  roll: (m, a) => `<rect x="14" y="18" width="30" height="28" rx="6" fill="${m}"/><ellipse cx="44" cy="32" rx="7" ry="14" fill="${a}"/><path d="M14 28 H40 M14 38 H40" stroke="${a}" stroke-width="3"/>`,
  spool: (m, a) => `<rect x="22" y="12" width="20" height="6" rx="2" fill="${m}"/><rect x="22" y="46" width="20" height="6" rx="2" fill="${m}"/><rect x="26" y="18" width="12" height="28" fill="${a}"/><path d="M26 24 H38 M26 32 H38 M26 40 H38" stroke="${m}" stroke-width="2"/>`,
  flame: (m, a) => `<path d="M32 6 Q46 24 44 38 a13 14 0 0 1 -26 0 Q20 26 28 16 Q28 24 34 26 Q30 14 32 6 Z" fill="${m}"/><path d="M32 30 Q40 38 38 46 a7 7 0 0 1 -13 0 Q24 38 32 30 Z" fill="${a}"/>`,
  shard: (m, a) => `<path d="M36 6 L48 34 L32 58 L20 30 Z" fill="${m}"/><path d="M36 6 L32 58 M20 30 H48" stroke="${a}" stroke-width="3"/>`,
  ring: (m, a) => `<circle cx="32" cy="40" r="15" fill="none" stroke="${m}" stroke-width="7"/><path d="M32 6 L43 19 L32 28 L21 19 Z" fill="${a}"/>`,
  amulet: (m, a) => `<path d="M14 8 Q32 36 50 8" fill="none" stroke="${m}" stroke-width="4"/><path d="M32 28 L43 41 L32 57 L21 41 Z" fill="${a}"/><circle cx="32" cy="41" r="4" fill="${m}"/>`,
  earring: (m, a) => `<circle cx="32" cy="14" r="6" fill="none" stroke="${m}" stroke-width="4"/><path d="M32 20 L42 38 L32 56 L22 38 Z" fill="${a}"/>`,
  brooch: (m, a) => `<circle cx="32" cy="32" r="18" fill="${m}"/><path d="M32 18 L38 32 L32 46 L26 32 Z" fill="${a}"/><circle cx="32" cy="32" r="4" fill="${m}"/>`,
  circlet: (m, a) => `<path d="M10 30 Q32 50 54 30" fill="none" stroke="${m}" stroke-width="6"/><path d="M32 34 L39 44 L32 54 L25 44 Z" fill="${a}"/><circle cx="16" cy="36" r="4" fill="${a}"/><circle cx="48" cy="36" r="4" fill="${a}"/>`,
  bracelet: (m, a) => `<ellipse cx="32" cy="32" rx="20" ry="15" fill="none" stroke="${m}" stroke-width="8"/><circle cx="32" cy="47" r="6" fill="${a}"/>`,
  pendant: (m, a) => `<path d="M18 6 L32 26 L46 6" fill="none" stroke="${m}" stroke-width="4"/><circle cx="32" cy="40" r="14" fill="${m}"/><circle cx="32" cy="40" r="7" fill="${a}"/>`,
  anklet: (m, a) => `<path d="M12 24 Q32 44 52 24" fill="none" stroke="${m}" stroke-width="5"/><g fill="${a}"><circle cx="20" cy="33" r="4"/><circle cx="32" cy="38" r="5"/><circle cx="44" cy="33" r="4"/></g>`,
  clasp: (m, a) => `<path d="M14 20 Q32 8 50 20 L44 34 Q32 26 20 34 Z" fill="${m}"/><path d="M20 34 L26 52 L32 40 L38 52 L44 34" fill="${a}"/>`,
  signet: (m, a) => `<circle cx="32" cy="42" r="14" fill="none" stroke="${m}" stroke-width="7"/><rect x="20" y="10" width="24" height="18" rx="4" fill="${m}"/><path d="M32 14 L37 19 L32 24 L27 19 Z" fill="${a}"/>`,
};

function formatSize(n) {
  // Preserve tiny positive sizes (0.0001 must not serialize as "0").
  return String(n);
}

export function getItemIconSvg(id, options) {
  const it = getItem(id);
  if (!it) return null;
  let size = 64;
  let prefix = null;
  if (options !== undefined) {
    const errors = [];
    const o = snapshotRecord(options, ['size', 'idPrefix'], 'options', errors);
    if (!o || errors.length) return null;
    if ('size' in o) {
      if (typeof o.size !== 'number' || !Number.isFinite(o.size)
          || o.size <= 0 || o.size > 1024) return null;
      size = o.size;
    }
    if ('idPrefix' in o) {
      if (typeof o.idPrefix !== 'string' || !/^[a-zA-Z][a-zA-Z0-9_-]{0,31}$/.test(o.idPrefix)) return null;
      prefix = o.idPrefix;
    }
  }
  if (prefix === null) { callCounter += 1; prefix = `ww6i${callCounter}`; }
  const g = GRADE_STYLES[it.grade];
  const gid = `${prefix}-${it.id}`;
  const shape = SHAPES[it.motif](`url(#${gid})`, it.accent);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${formatSize(size)}" height="${formatSize(size)}" viewBox="0 0 64 64" role="img" aria-label="${it.nameKo}">`
    + `<defs><linearGradient id="${gid}" x1="0" y1="0" x2="0" y2="1">`
    + `<stop offset="0" stop-color="${it.accent}"/><stop offset="0.45" stop-color="${it.metal}"/>`
    + `<stop offset="1" stop-color="${g.glow}"/></linearGradient></defs>`
    + `<rect x="2" y="2" width="60" height="60" rx="10" fill="#14161c" stroke="${g.frame}" stroke-width="2.5"/>`
    + `<circle cx="32" cy="32" r="24" fill="${g.glow}" opacity="${g.glowOpacity}"/>`
    + shape + `</svg>`;
}
