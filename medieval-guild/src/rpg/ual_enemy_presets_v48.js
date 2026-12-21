// DDD2: 1막 인간형 적 6종 UAL 14슬롯 외형 블록 조합 데이터.
// 순수 데이터/로직 모듈. DOM/Math.random 없음. 숫자는 테스트 가설이며
// 본편 통합·실제 렌더·실기기는 미검증이다.
export const VERIFICATION_LEVELS = Object.freeze({
  module: 'module-qa-only',
  integration: 'unverified',
  device: 'unverified',
});

export const UAL_SLOTS = Object.freeze([
  'face', 'hair', 'helm', 'chest', 'shoulderL', 'shoulderR',
  'gauntletL', 'gauntletR', 'belt', 'greaveL', 'greaveR',
  'cape', 'weaponR', 'offhandL',
]);

const SLOT_JOINT = Object.freeze({
  face: 'head', hair: 'head', helm: 'head', chest: 'spine',
  shoulderL: 'shoulder_l', shoulderR: 'shoulder_r',
  gauntletL: 'hand_l', gauntletR: 'hand_r', belt: 'pelvis',
  greaveL: 'shin_l', greaveR: 'shin_r', cape: 'spine',
  weaponR: 'hand_r', offhandL: 'hand_l',
});

const SLOT_MATERIALS = Object.freeze({
  face: ['skin'], hair: ['hair'], helm: ['leather', 'iron', 'darksteel', 'cloth'],
  chest: ['leather', 'iron', 'darksteel', 'cloth'],
  shoulderL: ['leather', 'iron', 'darksteel', 'cloth'],
  shoulderR: ['leather', 'iron', 'darksteel', 'cloth'],
  gauntletL: ['leather', 'iron', 'darksteel', 'cloth'],
  gauntletR: ['leather', 'iron', 'darksteel', 'cloth'],
  belt: ['leather', 'iron', 'darksteel'],
  greaveL: ['leather', 'iron', 'darksteel', 'cloth'],
  greaveR: ['leather', 'iron', 'darksteel', 'cloth'],
  cape: ['cloth'], weaponR: ['iron', 'darksteel', 'wood'],
  offhandL: ['iron', 'darksteel', 'wood', 'leather', 'cloth'],
});

export const ENEMY_GRADES = Object.freeze(['common', 'rare', 'legendary']);
const GRADE_GLOW_CAP = Object.freeze({ common: 0, rare: 0.35, legendary: 0.8 });
const GRADE_TRI_MULT = Object.freeze({ common: 1, rare: 1.35, legendary: 1.8 });
const MIRROR_PAIRS = Object.freeze([
  ['shoulderL', 'shoulderR'], ['gauntletL', 'gauntletR'], ['greaveL', 'greaveR'],
]);

const SLOT_BASE_TRIS = Object.freeze({
  face: 420, hair: 380, helm: 520, chest: 980, shoulderL: 460, shoulderR: 460,
  gauntletL: 340, gauntletR: 340, belt: 260, greaveL: 520, greaveR: 520,
  cape: 640, weaponR: 700, offhandL: 480,
});

const ENEMY_DEFS = Object.freeze([
  { id: 'bandit', nameKo: '산적', grade: 'common', zone: 'blood_wasteland', levelMin: 3, levelMax: 8, weapon: 'dagger', offhand: 'none', palette: '#8a5a33', armor: 'leather', helmMaterial: 'leather' },
  { id: 'brute', nameKo: '피투성이 거한', grade: 'common', zone: 'blood_wasteland', levelMin: 5, levelMax: 10, weapon: 'axe', offhand: 'none', palette: '#7a2e22', armor: 'leather', helmMaterial: 'leather' },
  { id: 'guardian', nameKo: '타락한 수호병', grade: 'rare', zone: 'catacombs', levelMin: 8, levelMax: 14, weapon: 'spear', offhand: 'shield', palette: '#4c5a68', armor: 'iron', helmMaterial: 'iron' },
  { id: 'cultist', nameKo: '잿빛 신도', grade: 'rare', zone: 'cursed_forest', levelMin: 7, levelMax: 13, weapon: 'staff', offhand: 'tome', palette: '#5b4a6e', armor: 'cloth', helmMaterial: 'cloth' },
  { id: 'fallen_knight', nameKo: '타락기사', grade: 'legendary', zone: 'abyss_altar', levelMin: 12, levelMax: 18, weapon: 'sword', offhand: 'shield', palette: '#23232e', armor: 'darksteel', helmMaterial: 'darksteel' },
  { id: 'assassin', nameKo: '심연 암살자', grade: 'legendary', zone: 'blood_corridor', levelMin: 11, levelMax: 17, weapon: 'dagger', offhand: 'dagger', palette: '#1d2b2b', armor: 'darksteel', helmMaterial: 'darksteel' },
]);

const ZONES = Object.freeze(['blood_wasteland', 'cursed_forest', 'catacombs', 'blood_corridor', 'abyss_altar']);
const WEAPONS = Object.freeze(['dagger', 'axe', 'spear', 'staff', 'sword']);
const OFFHANDS = Object.freeze(['none', 'shield', 'tome', 'dagger']);
const WEAPON_MATERIAL = Object.freeze({ dagger: 'iron', axe: 'iron', spear: 'wood', staff: 'wood', sword: 'darksteel' });
const OFFHAND_MATERIAL = Object.freeze({ none: 'leather', shield: 'iron', tome: 'cloth', dagger: 'iron' });

function materialFor(def, slot) {
  if (slot === 'face') return 'skin';
  if (slot === 'hair') return 'hair';
  if (slot === 'helm') return def.helmMaterial;
  if (slot === 'cape') return 'cloth';
  if (slot === 'weaponR') return def.id === 'assassin' ? 'darksteel' : WEAPON_MATERIAL[def.weapon];
  if (slot === 'offhandL') return def.id === 'fallen_knight' ? 'darksteel' : OFFHAND_MATERIAL[def.offhand];
  if (slot === 'belt') return def.armor === 'cloth' ? 'leather' : def.armor;
  return def.armor;
}

function buildPreset(def) {
  const slots = {};
  for (const slot of UAL_SLOTS) {
    const desktop = Math.round(SLOT_BASE_TRIS[slot] * GRADE_TRI_MULT[def.grade]);
    slots[slot] = {
      blockId: `${def.id}_${slot}_${def.grade}`,
      joint: SLOT_JOINT[slot],
      material: materialFor(def, slot),
      palette: def.palette,
      trisDesktop: desktop,
      trisMobile: Math.floor(desktop * 0.55),
      glow: def.grade === 'common' ? 0 : def.grade === 'rare' ? 0.2 : 0.6,
      cosmeticOnly: slot === 'cape',
    };
  }
  return {
    id: def.id, nameKo: def.nameKo, grade: def.grade, zone: def.zone,
    levelMin: def.levelMin, levelMax: def.levelMax,
    weapon: def.weapon, offhand: def.offhand, palette: def.palette, slots,
  };
}

export const ENEMY_PRESETS = Object.freeze(ENEMY_DEFS.map((d) => Object.freeze(buildPreset(d))));

// --- descriptor 스냅샷 (getter 미실행, sparse/순환 거부) ---
function snap(value, depth = 0, seen = new Set()) {
  if (value === null || typeof value === 'string' || typeof value === 'boolean') return { ok: true, value };
  if (typeof value === 'number') return Number.isFinite(value) ? { ok: true, value } : { ok: false };
  if (typeof value !== 'object' || depth > 8 || seen.has(value)) return { ok: false };
  seen.add(value);
  try {
    if (Array.isArray(value)) {
      if (value.length > 1000) return { ok: false };
      const out = [];
      for (let i = 0; i < value.length; i++) {
        const d = Object.getOwnPropertyDescriptor(value, String(i));
        if (!d || !('value' in d)) return { ok: false };
        const s = snap(d.value, depth + 1, seen);
        if (!s.ok) return s;
        out.push(s.value);
      }
      return { ok: true, value: out };
    }
    const proto = Object.getPrototypeOf(value);
    if (proto !== Object.prototype && proto !== null) return { ok: false };
    const out = {};
    for (const key of Object.keys(value)) {
      const d = Object.getOwnPropertyDescriptor(value, key);
      if (!d || !('value' in d)) return { ok: false };
      const s = snap(d.value, depth + 1, seen);
      if (!s.ok) return s;
      out[key] = s.value;
    }
    // 비열거 접근자도 거부
    for (const key of Object.getOwnPropertyNames(value)) {
      const d = Object.getOwnPropertyDescriptor(value, key);
      if (d && !('value' in d)) return { ok: false };
    }
    return { ok: true, value: out };
  } finally {
    seen.delete(value);
  }
}

const isInt = (v, lo, hi) => Number.isInteger(v) && v >= lo && v <= hi;
const KO = /^[가-힣][가-힣 ]*$/;
const HEX = /^#[0-9a-f]{6}$/;
const exactKeys = (obj, keys) => {
  const ks = Object.keys(obj);
  return ks.length === keys.length && keys.every((k) => Object.prototype.hasOwnProperty.call(obj, k));
};

const PRESET_KEYS = ['id', 'nameKo', 'grade', 'zone', 'levelMin', 'levelMax', 'weapon', 'offhand', 'palette', 'slots'];
const BLOCK_KEYS = ['blockId', 'joint', 'material', 'palette', 'trisDesktop', 'trisMobile', 'glow', 'cosmeticOnly'];

export function validatePreset(input) {
  const s = snap(input);
  if (!s.ok) return { ok: false, reason: 'polluted-input' };
  const p = s.value;
  if (!p || typeof p !== 'object' || Array.isArray(p) || !exactKeys(p, PRESET_KEYS)) return { ok: false, reason: 'shape' };
  const def = ENEMY_DEFS.find((d) => d.id === p.id);
  if (!def) return { ok: false, reason: 'unregistered-enemy' };
  if (typeof p.nameKo !== 'string' || !KO.test(p.nameKo) || p.nameKo !== def.nameKo) return { ok: false, reason: 'name' };
  if (!ENEMY_GRADES.includes(p.grade) || p.grade !== def.grade) return { ok: false, reason: 'grade' };
  if (!ZONES.includes(p.zone) || p.zone !== def.zone) return { ok: false, reason: 'zone' };
  if (!isInt(p.levelMin, 1, 60) || !isInt(p.levelMax, 1, 60) || p.levelMin > p.levelMax) return { ok: false, reason: 'level' };
  if (!WEAPONS.includes(p.weapon) || p.weapon !== def.weapon) return { ok: false, reason: 'weapon' };
  if (!OFFHANDS.includes(p.offhand) || p.offhand !== def.offhand) return { ok: false, reason: 'offhand' };
  if (typeof p.palette !== 'string' || !HEX.test(p.palette)) return { ok: false, reason: 'palette' };
  if (!p.slots || typeof p.slots !== 'object' || Array.isArray(p.slots) || !exactKeys(p.slots, [...UAL_SLOTS])) {
    return { ok: false, reason: 'slots' };
  }
  for (const slot of UAL_SLOTS) {
    const b = p.slots[slot];
    if (!b || typeof b !== 'object' || Array.isArray(b) || !exactKeys(b, BLOCK_KEYS)) return { ok: false, reason: `block:${slot}` };
    if (b.blockId !== `${p.id}_${slot}_${p.grade}`) return { ok: false, reason: `blockId:${slot}` };
    if (b.joint !== SLOT_JOINT[slot]) return { ok: false, reason: `joint:${slot}` };
    if (!SLOT_MATERIALS[slot].includes(b.material)) return { ok: false, reason: `material:${slot}` };
    if (typeof b.palette !== 'string' || !HEX.test(b.palette) || b.palette !== p.palette) return { ok: false, reason: `palette:${slot}` };
    if (!isInt(b.trisDesktop, 1, 20000) || !isInt(b.trisMobile, 1, 20000)) return { ok: false, reason: `tris:${slot}` };
    if (b.trisMobile >= b.trisDesktop) return { ok: false, reason: `mobile-tris:${slot}` };
    if (typeof b.glow !== 'number' || b.glow < 0 || b.glow > GRADE_GLOW_CAP[p.grade]) return { ok: false, reason: `glow:${slot}` };
    if (b.cosmeticOnly !== (slot === 'cape')) return { ok: false, reason: `cosmetic:${slot}` };
  }
  for (const [l, r] of MIRROR_PAIRS) {
    const a = p.slots[l]; const b = p.slots[r];
    if (a.material !== b.material || a.trisDesktop !== b.trisDesktop || a.trisMobile !== b.trisMobile || a.glow !== b.glow) {
      return { ok: false, reason: `mirror:${l}` };
    }
  }
  return { ok: true, preset: p };
}

export function validateCatalog(input = ENEMY_PRESETS) {
  const s = snap(input);
  if (!s.ok || !Array.isArray(s.value)) return { ok: false, reason: 'polluted-input' };
  const list = s.value;
  if (list.length !== ENEMY_DEFS.length) return { ok: false, reason: 'count' };
  const ids = new Set();
  const grades = { common: 0, rare: 0, legendary: 0 };
  for (const item of list) {
    const v = validatePreset(item);
    if (!v.ok) return v;
    if (ids.has(v.preset.id)) return { ok: false, reason: 'duplicate' };
    ids.add(v.preset.id);
    grades[v.preset.grade] += 1;
  }
  if (ENEMY_DEFS.some((d) => !ids.has(d.id))) return { ok: false, reason: 'missing-enemy' };
  if (grades.common !== 2 || grades.rare !== 2 || grades.legendary !== 2) return { ok: false, reason: 'grade-count' };
  return { ok: true, count: list.length, grades };
}

export function getPreset(id) {
  if (typeof id !== 'string') return null;
  return ENEMY_PRESETS.find((p) => p.id === id) ?? null;
}

export function listPresets(filter = {}) {
  const s = snap(filter);
  if (!s.ok || !s.value || typeof s.value !== 'object' || Array.isArray(s.value)) return [];
  const f = s.value;
  if (Object.keys(f).some((k) => !['grade', 'zone'].includes(k))) return [];
  if (f.grade !== undefined && !ENEMY_GRADES.includes(f.grade)) return [];
  if (f.zone !== undefined && !ZONES.includes(f.zone)) return [];
  return ENEMY_PRESETS.filter((p) =>
    (f.grade === undefined || p.grade === f.grade) &&
    (f.zone === undefined || p.zone === f.zone));
}

export function planAssembly(input) {
  const s = snap(input);
  if (!s.ok || !s.value || typeof s.value !== 'object' || Array.isArray(s.value)) return { ok: false, reason: 'polluted-input' };
  const req = s.value;
  if (!exactKeys(req, ['enemyId', 'overrides'])) return { ok: false, reason: 'shape' };
  const base = getPreset(req.enemyId);
  if (!base) return { ok: false, reason: 'unregistered-enemy' };
  if (!req.overrides || typeof req.overrides !== 'object' || Array.isArray(req.overrides)) return { ok: false, reason: 'overrides' };
  const merged = JSON.parse(JSON.stringify(base));
  const filled = [];
  for (const slot of UAL_SLOTS) if (!(slot in req.overrides)) filled.push(slot);
  for (const [slot, block] of Object.entries(req.overrides)) {
    if (!UAL_SLOTS.includes(slot)) return { ok: false, reason: `unregistered-slot:${slot}` };
    merged.slots[slot] = block;
  }
  const v = validatePreset(merged);
  if (!v.ok) return v;
  let trisDesktop = 0; let trisMobile = 0;
  for (const slot of UAL_SLOTS) {
    trisDesktop += merged.slots[slot].trisDesktop;
    trisMobile += merged.slots[slot].trisMobile;
  }
  return {
    ok: true, enemyId: base.id, grade: base.grade, preset: merged,
    filledFromBase: filled, trisDesktop, trisMobile,
    saveSpec: { atomic: true, cosmeticSlotsExcludedFromGearSave: ['cape'] },
  };
}

export function planSwap(input) {
  const s = snap(input);
  if (!s.ok || !s.value || typeof s.value !== 'object' || Array.isArray(s.value)) return { ok: false, reason: 'polluted-input' };
  const req = s.value;
  if (!exactKeys(req, ['enemyId', 'slot', 'block'])) return { ok: false, reason: 'shape' };
  if (!UAL_SLOTS.includes(req.slot)) return { ok: false, reason: 'unregistered-slot' };
  const pair = MIRROR_PAIRS.find(([l, r]) => l === req.slot || r === req.slot);
  const overrides = { [req.slot]: req.block };
  // 거울 쌍은 반대쪽도 같은 재질/트라이로 함께 교체해야 등급이 갈라지지 않는다.
  if (pair && req.block && typeof req.block === 'object' && !Array.isArray(req.block)) {
    const other = pair[0] === req.slot ? pair[1] : pair[0];
    const base = getPreset(req.enemyId);
    if (!base) return { ok: false, reason: 'unregistered-enemy' };
    overrides[other] = { ...req.block, blockId: `${base.id}_${other}_${base.grade}`, joint: SLOT_JOINT[other] };
  }
  const plan = planAssembly({ enemyId: req.enemyId, overrides });
  if (!plan.ok) return plan;
  return { ...plan, swappedSlot: req.slot, mirrorSynced: Boolean(pair) };
}
