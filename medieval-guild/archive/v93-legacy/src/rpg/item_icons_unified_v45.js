// SS1 — unified dark-fantasy metallic SVG item icons (v45).
// Pure ES module: no DOM, no Math.random. All inputs are registry-checked
// (fail-closed); unknown slot/grade/subKind never falls back to a guess.
// Numbers/palettes are presentation hypotheses until main-game integration
// and real-device render are verified.

export const VERIFICATION_LEVELS = Object.freeze({
  moduleData: 'verified-by-qa',
  browserRender: 'unverified',
  mainIntegration: 'unverified',
  realDevice: 'unverified',
});

export const REQUIRED_SLOTS = Object.freeze([
  'weapon', 'helmet', 'armor', 'gloves', 'boots',
  'ring', 'amulet', 'potion', 'gem', 'rune',
]);

export const ICON_GRADES = Object.freeze([
  'common', 'uncommon', 'rare', 'epic', 'legendary', 'mythic',
]);

export const SUBKINDS_BY_SLOT = Object.freeze({
  weapon: Object.freeze(['sword', 'axe', 'mace', 'dagger', 'bow', 'crossbow', 'staff', 'wand', 'spear', 'shield']),
  helmet: Object.freeze(['helm', 'hood', 'crown', 'circlet']),
  armor: Object.freeze(['plate', 'mail', 'robe', 'leather', 'cloak']),
  gloves: Object.freeze(['gauntlets', 'gloves', 'wraps']),
  boots: Object.freeze(['sabatons', 'boots', 'shoes', 'greaves']),
  ring: Object.freeze(['band', 'signet', 'seal']),
  amulet: Object.freeze(['pendant', 'necklace', 'talisman']),
  potion: Object.freeze(['health', 'mana', 'stamina', 'elixir', 'antidote']),
  gem: Object.freeze(['ruby', 'sapphire', 'emerald', 'topaz', 'amethyst', 'diamond']),
  rune: Object.freeze(['fire', 'frost', 'lightning', 'shadow', 'holy']),
});

export const DEFAULT_SUBKIND = Object.freeze({
  weapon: 'sword', helmet: 'helm', armor: 'plate', gloves: 'gauntlets',
  boots: 'boots', ring: 'band', amulet: 'pendant', potion: 'health',
  gem: 'ruby', rune: 'fire',
});

// Explicit main-game slot aliases -> canonical category. Anything not listed
// here (or in REQUIRED_SLOTS) is rejected, never guessed.
export const SLOT_ALIASES = Object.freeze({
  helm: 'helmet', chest: 'armor', cape: 'armor', offhand: 'weapon',
  mainhand: 'weapon', necklace: 'amulet', consumable: 'potion',
});

export const GRADE_STYLES = Object.freeze({
  common: Object.freeze({ frame: '#8a8f98', glow: '#3a3f47', accent: '#c9ced6', glowOpacity: 0.18 }),
  uncommon: Object.freeze({ frame: '#4caf6d', glow: '#1d5c33', accent: '#a7e8bc', glowOpacity: 0.30 }),
  rare: Object.freeze({ frame: '#3f8cff', glow: '#173f7a', accent: '#b3d4ff', glowOpacity: 0.38 }),
  epic: Object.freeze({ frame: '#a259e6', glow: '#4a1f7a', accent: '#ddc2ff', glowOpacity: 0.46 }),
  legendary: Object.freeze({ frame: '#f0a832', glow: '#7a4a08', accent: '#ffe1a3', glowOpacity: 0.55 }),
  mythic: Object.freeze({ frame: '#ff4d6d', glow: '#7a1030', accent: '#ffc2d1', glowOpacity: 0.65 }),
});

const SUBKIND_ACCENTS = Object.freeze({
  health: '#e5484d', mana: '#3f8cff', stamina: '#4caf6d', elixir: '#f0a832', antidote: '#7bd88a',
  ruby: '#e5484d', sapphire: '#3f8cff', emerald: '#2fbf71', topaz: '#f5c542',
  amethyst: '#a259e6', diamond: '#e8f4ff',
  fire: '#ff7a29', frost: '#7ad9ff', lightning: '#ffe14d', shadow: '#8b5cf6', holy: '#fff3b0',
});

const SLOT_SET = new Set(REQUIRED_SLOTS);
const GRADE_SET = new Set(ICON_GRADES);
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

function formatSize(n) {
  // Preserve tiny positive sizes (0.0001 must not serialize as "0").
  if (Number.isInteger(n)) return String(n);
  return String(n);
}

export function resolveSlot(slot) {
  if (typeof slot !== 'string') return null;
  if (SLOT_SET.has(slot)) return slot;
  if (Object.prototype.hasOwnProperty.call(SLOT_ALIASES, slot)) return SLOT_ALIASES[slot];
  return null;
}

const SHAPES = {
  weapon: (m, a) => `<path d="M32 6 L38 14 L30 40 L24 34 Z" fill="${m}"/><path d="M20 38 L26 44 L22 48 L16 42 Z" fill="${a}"/><rect x="13" y="45" width="10" height="5" rx="2" transform="rotate(45 18 47)" fill="#5a4632"/>`,
  helmet: (m, a) => `<path d="M14 42 V30 a18 18 0 0 1 36 0 V42 L42 42 V32 H22 V42 Z" fill="${m}"/><rect x="29" y="10" width="6" height="14" fill="${a}"/><rect x="14" y="42" width="36" height="5" rx="2" fill="${a}"/>`,
  armor: (m, a) => `<path d="M22 12 L32 18 L42 12 L50 22 L44 28 V52 H20 V28 L14 22 Z" fill="${m}"/><path d="M32 18 V52" stroke="${a}" stroke-width="3"/><circle cx="32" cy="30" r="5" fill="${a}"/>`,
  gloves: (m, a) => `<path d="M20 52 V26 a6 6 0 0 1 12 0 V18 a5 5 0 0 1 10 0 V34 a14 14 0 0 1 -8 18 Z" fill="${m}"/><rect x="18" y="48" width="24" height="7" rx="2" fill="${a}"/>`,
  boots: (m, a) => `<path d="M24 10 H38 V36 L50 44 V52 H24 Z" fill="${m}"/><rect x="24" y="46" width="26" height="6" fill="${a}"/><rect x="24" y="10" width="14" height="6" fill="${a}"/>`,
  ring: (m, a) => `<circle cx="32" cy="40" r="15" fill="none" stroke="${m}" stroke-width="7"/><path d="M32 8 L42 20 L32 28 L22 20 Z" fill="${a}"/>`,
  amulet: (m, a) => `<path d="M16 8 Q32 34 48 8" fill="none" stroke="${m}" stroke-width="4"/><path d="M32 28 L42 40 L32 56 L22 40 Z" fill="${a}"/><circle cx="32" cy="40" r="4" fill="${m}"/>`,
  potion: (m, a) => `<rect x="27" y="8" width="10" height="8" rx="2" fill="#5a4632"/><path d="M28 16 H36 V24 Q48 30 48 42 a16 13 0 0 1 -32 0 Q16 30 28 24 Z" fill="${m}"/><path d="M19 40 Q32 34 45 40 Q45 53 32 53 Q19 53 19 40 Z" fill="${a}"/>`,
  gem: (m, a) => `<path d="M18 16 H46 L56 30 L32 56 L8 30 Z" fill="${a}"/><path d="M8 30 H56 M18 16 L32 30 L46 16 M32 30 V56" stroke="${m}" stroke-width="2.5" fill="none"/>`,
  rune: (m, a) => `<path d="M20 8 H44 L52 20 V48 L40 56 H20 L12 44 V16 Z" fill="${m}"/><path d="M36 18 L26 36 H34 L28 50 L44 30 H35 Z" fill="${a}"/>`,
};

export function getUnifiedItemIconSvg(slot, grade, subKind, options) {
  const errors = [];
  const canonical = resolveSlot(slot);
  if (!canonical) errors.push(`slot:unregistered:${String(slot)}`);
  const gradeId = grade === undefined ? 'common' : grade;
  if (typeof gradeId !== 'string' || !GRADE_SET.has(gradeId)) {
    errors.push(`grade:unregistered:${String(grade)}`);
  }
  let sub = subKind;
  if (canonical) {
    if (sub === undefined) sub = DEFAULT_SUBKIND[canonical];
    if (typeof sub !== 'string' || !SUBKINDS_BY_SLOT[canonical].includes(sub)) {
      errors.push(`subKind:not-in-slot:${canonical}:${String(subKind)}`);
    }
  } else if (sub !== undefined && typeof sub !== 'string') {
    errors.push('subKind:not-string');
  }

  let size = 64;
  let idPrefix = null;
  if (options !== undefined) {
    const snap = snapshotRecord(options, ['size', 'idPrefix'], 'options', errors);
    if (snap) {
      if ('size' in snap) {
        if (typeof snap.size !== 'number' || !Number.isFinite(snap.size) || snap.size <= 0 || snap.size > 1024) {
          errors.push('options:size-out-of-range');
        } else size = snap.size;
      }
      if ('idPrefix' in snap) {
        if (typeof snap.idPrefix !== 'string' || !/^[A-Za-z][A-Za-z0-9_-]{0,31}$/.test(snap.idPrefix)) {
          errors.push('options:idPrefix-invalid');
        } else idPrefix = snap.idPrefix;
      }
    }
  }
  if (errors.length) return { ok: false, errors };

  const style = GRADE_STYLES[gradeId];
  const accent = SUBKIND_ACCENTS[sub] || style.accent;
  const prefix = idPrefix || `ss1i${++callCounter}`;
  const metal = `url(#${prefix}-metal)`;
  const acc = `url(#${prefix}-accent)`;
  const sizeText = formatSize(size);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="${sizeText}" height="${sizeText}" role="img" aria-label="${canonical} ${sub} ${gradeId}">`
    + `<defs><linearGradient id="${prefix}-metal" x1="0" y1="0" x2="1" y2="1">`
    + `<stop offset="0" stop-color="#e8ecf2"/><stop offset="0.45" stop-color="#9aa3b2"/><stop offset="1" stop-color="#4a505c"/></linearGradient>`
    + `<linearGradient id="${prefix}-accent" x1="0" y1="0" x2="0" y2="1">`
    + `<stop offset="0" stop-color="${accent}"/><stop offset="1" stop-color="${style.glow}"/></linearGradient>`
    + `<radialGradient id="${prefix}-glow"><stop offset="0" stop-color="${style.glow}" stop-opacity="${style.glowOpacity}"/><stop offset="1" stop-color="${style.glow}" stop-opacity="0"/></radialGradient></defs>`
    + `<rect x="2" y="2" width="60" height="60" rx="10" fill="#14171d" stroke="${style.frame}" stroke-width="2.5"/>`
    + `<circle cx="32" cy="32" r="27" fill="url(#${prefix}-glow)"/>`
    + SHAPES[canonical](metal, acc)
    + `</svg>`;
  return { ok: true, slot: canonical, grade: gradeId, subKind: sub, svg };
}

export function listIconCatalog() {
  const entries = [];
  for (const slot of REQUIRED_SLOTS) {
    for (const subKind of SUBKINDS_BY_SLOT[slot]) {
      for (const grade of ICON_GRADES) entries.push({ slot, subKind, grade });
    }
  }
  return entries;
}

// Completeness proof: every required slot/grade/subKind maps to a valid SVG
// (mapping 누락 0). An optional registry override exists so QA can prove the
// checker itself rejects missing/extra/duplicate entries.
export function validateIconCatalog(registry) {
  const errors = [];
  let slots = SUBKINDS_BY_SLOT;
  let grades = ICON_GRADES;
  if (registry !== undefined) {
    const snap = snapshotRecord(registry, ['slots', 'grades'], 'registry', errors);
    if (!snap) return { ok: false, errors, checked: 0 };
    if ('slots' in snap) slots = snap.slots;
    if ('grades' in snap) grades = snap.grades;
  }
  if (!isPlainRecord(slots)) return { ok: false, errors: ['registry:slots-not-object'], checked: 0 };
  if (!Array.isArray(grades)) return { ok: false, errors: ['registry:grades-not-array'], checked: 0 };

  for (const slot of REQUIRED_SLOTS) {
    if (!Object.prototype.hasOwnProperty.call(slots, slot)) errors.push(`missing-slot:${slot}`);
  }
  for (const key of Object.keys(slots)) {
    if (!SLOT_SET.has(key)) errors.push(`extra-slot:${key}`);
  }
  const gradeSeen = new Set();
  for (let i = 0; i < grades.length; i++) {
    if (!(i in grades)) { errors.push(`grades:sparse:${i}`); continue; }
    if (!GRADE_SET.has(grades[i])) errors.push(`grade:unregistered:${String(grades[i])}`);
    if (gradeSeen.has(grades[i])) errors.push(`grade:duplicate:${String(grades[i])}`);
    gradeSeen.add(grades[i]);
  }
  for (const grade of ICON_GRADES) {
    if (!gradeSeen.has(grade)) errors.push(`missing-grade:${grade}`);
    const st = GRADE_STYLES[grade];
    if (!st || typeof st.frame !== 'string' || typeof st.glow !== 'string') {
      errors.push(`grade-style-missing:${grade}`);
    }
  }

  let checked = 0;
  for (const slot of REQUIRED_SLOTS) {
    const subs = slots[slot];
    if (!Array.isArray(subs) || subs.length === 0) { errors.push(`subkinds:empty:${slot}`); continue; }
    const seen = new Set();
    for (let i = 0; i < subs.length; i++) {
      if (!(i in subs)) { errors.push(`subkinds:sparse:${slot}:${i}`); continue; }
      const sub = subs[i];
      if (typeof sub !== 'string' || !SUBKINDS_BY_SLOT[slot].includes(sub)) {
        errors.push(`subkind:unregistered:${slot}:${String(sub)}`); continue;
      }
      if (seen.has(sub)) errors.push(`subkind:duplicate:${slot}:${sub}`);
      seen.add(sub);
      for (const grade of ICON_GRADES) {
        const r = getUnifiedItemIconSvg(slot, grade, sub, { idPrefix: 'ss1check' });
        checked++;
        if (!r.ok) { errors.push(`render-failed:${slot}:${sub}:${grade}`); continue; }
        if (!r.svg.includes('viewBox="0 0 64 64"') || r.svg.includes('undefined') || r.svg.includes('NaN')) {
          errors.push(`svg-invalid:${slot}:${sub}:${grade}`);
        }
        const ids = [...r.svg.matchAll(/ id="([^"]+)"/g)].map((m) => m[1]);
        if (new Set(ids).size !== ids.length) errors.push(`svg-duplicate-id:${slot}:${sub}:${grade}`);
        for (const ref of r.svg.matchAll(/url\(#([^)]+)\)/g)) {
          if (!ids.includes(ref[1])) errors.push(`svg-dangling-ref:${slot}:${sub}:${grade}:${ref[1]}`);
        }
      }
    }
    for (const sub of SUBKINDS_BY_SLOT[slot]) {
      if (!seen.has(sub)) errors.push(`missing-subkind:${slot}:${sub}`);
    }
  }
  return { ok: errors.length === 0, errors, checked };
}
