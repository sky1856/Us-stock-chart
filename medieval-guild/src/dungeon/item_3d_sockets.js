// item_3d_sockets.js — 《다크 솔트》 장비 → 3D 소켓 외형 리졸버 (순수 데이터/함수).
// 다크초코 3D 엔진 v4.1의 5소켓(HelmetSocket, L/R_PauldronSocket, R_SwordSocket,
// L_ShieldSocket)에 본편 장비 슬롯·등급·직업을 매핑해 프리셋/색조/오라를 결정한다.
// DOM·Math.random·외부 import 금지. 모든 반환값은 깊은 동결, 입력은 절대 변경하지 않는다.
// 잘못된 입력은 예외 없이 빈 결과/기본값으로 흡수한다(무변경·결정론).

export const ITEM_3D_SOCKETS_VERSION = 1;

/* ── 소켓 ─────────────────────────────────────────────────── */
export const SOCKETS = Object.freeze([
  'HelmetSocket', 'L_PauldronSocket', 'R_PauldronSocket', 'R_SwordSocket', 'L_ShieldSocket',
]);

// 엔진이 그대로 쓸 수 있는 기본 앵커(캐릭터 로컬 좌표, m 단위)·회전(rad).
export const SOCKET_META = Object.freeze({
  HelmetSocket: Object.freeze({ side: 'center', kind: 'helmet', anchor: Object.freeze([0, 1.62, 0]), rotation: Object.freeze([0, 0, 0]) }),
  L_PauldronSocket: Object.freeze({ side: 'left', kind: 'pauldron', anchor: Object.freeze([-0.34, 1.42, 0]), rotation: Object.freeze([0, 0, 0.12]) }),
  R_PauldronSocket: Object.freeze({ side: 'right', kind: 'pauldron', anchor: Object.freeze([0.34, 1.42, 0]), rotation: Object.freeze([0, 0, -0.12]) }),
  R_SwordSocket: Object.freeze({ side: 'right', kind: 'weapon', anchor: Object.freeze([0.42, 0.95, 0.05]), rotation: Object.freeze([0, 0, 0]) }),
  L_ShieldSocket: Object.freeze({ side: 'left', kind: 'shield', anchor: Object.freeze([-0.42, 0.95, 0.05]), rotation: Object.freeze([0, 0, 0]) }),
});

/* ── 슬롯 / 등급 / 직업 ───────────────────────────────────── */
// 본편 슬롯 + 호환 입력(shield/offhand). ring/boots는 5소켓에 붙지 않는다(오라 전용 후보).
export const EQUIP_SLOTS = Object.freeze(['weapon', 'helmet', 'armor', 'gloves', 'ring', 'boots']);
export const COMPAT_SLOTS = Object.freeze(['shield', 'offhand']);
export const CLASSES = Object.freeze(['warrior', 'mage', 'rogue', 'ranger']);
// 외형 티어(프리셋 기준) 3단계. 호환 rarity는 아래 표로 정규화하되 오라 강도는 원본 등급을 따른다.
export const GRADES = Object.freeze(['common', 'rare', 'legendary']);
export const RARITIES = Object.freeze(['common', 'magic', 'rare', 'epic', 'set', 'unique', 'legendary']);

const SLOT_ALIASES = Object.freeze({
  weapon: 'weapon', mainhand: 'weapon', main_hand: 'weapon',
  helmet: 'helmet', helm: 'helmet', head: 'helmet',
  armor: 'armor', chest: 'armor', body: 'armor',
  gloves: 'gloves', glove: 'gloves', hands: 'gloves',
  ring: 'ring', boots: 'boots', boot: 'boots', feet: 'boots',
  shield: 'shield', offhand: 'offhand', off_hand: 'offhand', sub: 'offhand',
});

// 슬롯 → 소켓. armor/gloves는 양쪽 견갑, weapon은 오른손, shield/offhand는 왼손.
export const SLOT_TO_SOCKETS = Object.freeze({
  weapon: Object.freeze(['R_SwordSocket']),
  helmet: Object.freeze(['HelmetSocket']),
  armor: Object.freeze(['L_PauldronSocket', 'R_PauldronSocket']),
  gloves: Object.freeze(['L_PauldronSocket', 'R_PauldronSocket']),
  shield: Object.freeze(['L_ShieldSocket']),
  offhand: Object.freeze(['L_ShieldSocket']),
  ring: Object.freeze([]),
  boots: Object.freeze([]),
});

// 같은 소켓을 두고 경합할 때의 슬롯 우선순위(오라 강도가 같을 때만 사용).
const SLOT_PRIORITY = Object.freeze({ armor: 3, gloves: 2, shield: 3, offhand: 2, weapon: 3, helmet: 3 });

const RARITY_TO_GRADE = Object.freeze({
  common: 'common', magic: 'common', rare: 'rare',
  epic: 'rare', set: 'legendary', unique: 'legendary', legendary: 'legendary',
});
const CLASS_ALIASES = Object.freeze({
  warrior: 'warrior', knight: 'warrior', fighter: 'warrior',
  mage: 'mage', wizard: 'mage', sorcerer: 'mage',
  rogue: 'rogue', assassin: 'rogue', thief: 'rogue',
  ranger: 'ranger', archer: 'ranger', hunter: 'ranger',
});

const normKey = (v) => (typeof v === 'string' ? v.trim().toLowerCase() : null);

/** 슬롯 문자열 정규화. 알 수 없으면 null. */
export function normalizeSlot(raw) {
  const k = normKey(raw);
  return k && Object.prototype.hasOwnProperty.call(SLOT_ALIASES, k) ? SLOT_ALIASES[k] : null;
}
/** rarity/grade 문자열 정규화(호환 등급 포함). 알 수 없으면 null. */
export function normalizeRarity(raw) {
  const k = normKey(raw);
  return k && RARITIES.includes(k) ? k : null;
}
/** 외형 티어(common/rare/legendary)로 정규화. 본편 MUSE_RARITY_TO_GRADE와 동일하게 magic→common, epic→rare, set/unique→legendary. */
export function normalizeGrade(raw) {
  const r = normalizeRarity(raw);
  return r ? RARITY_TO_GRADE[r] : null;
}
/** 직업 정규화(별칭 허용). 알 수 없으면 null. */
export function normalizeClass(raw) {
  const k = normKey(raw);
  return k && Object.prototype.hasOwnProperty.call(CLASS_ALIASES, k) ? CLASS_ALIASES[k] : null;
}
/** 슬롯이 붙는 소켓 목록(동결 복사본). 알 수 없는 슬롯은 빈 배열. */
export function socketsForSlot(rawSlot) {
  const slot = normalizeSlot(rawSlot);
  return Object.freeze(slot ? [...SLOT_TO_SOCKETS[slot]] : []);
}
/** 5소켓 목록(동결 복사본). */
export function listSockets() {
  return Object.freeze([...SOCKETS]);
}

/* ── 색조 ─────────────────────────────────────────────────── */
// 색조는 hex 문자열('#rrggbb')과 숫자(0xrrggbb) 양쪽으로 쓸 수 있게 항상 둘 다 제공한다.
export function parseTint(raw) {
  let value = null;
  if (typeof raw === 'number' && Number.isFinite(raw)) {
    value = Math.floor(raw);
  } else if (typeof raw === 'string') {
    const m = raw.trim().match(/^#?([0-9a-fA-F]{6})$/);
    if (m) value = parseInt(m[1], 16);
  }
  if (value === null || value < 0 || value > 0xffffff) return null;
  return Object.freeze({
    hex: `#${value.toString(16).padStart(6, '0')}`,
    value,
    rgb: Object.freeze([(value >> 16) & 255, (value >> 8) & 255, value & 255]),
  });
}
const tint = (hex) => parseTint(hex);

// 등급별 기본 색조(금속/천 톤) + 직업 강조색. 최종 색조 = 등급 톤, 강조색은 trim으로 분리.
const GRADE_TINT = Object.freeze({ common: tint('#8a8f98'), rare: tint('#c9a227'), legendary: tint('#e06a1b') });
const CLASS_ACCENT = Object.freeze({
  warrior: tint('#b03a2e'), mage: tint('#3a6fd8'), rogue: tint('#2e8b57'), ranger: tint('#6b8e23'),
});

/* ── 오라 ─────────────────────────────────────────────────── */
// 오라 강도/반경은 원본 rarity 7단계를 따른다(common은 오라 없음).
const AURA_BY_RARITY = Object.freeze({
  common: Object.freeze({ intensity: 0, radius: 0, color: tint('#8a8f98'), pulse: 0 }),
  magic: Object.freeze({ intensity: 0.25, radius: 0.35, color: tint('#4a7dd8'), pulse: 0.6 }),
  rare: Object.freeze({ intensity: 0.5, radius: 0.5, color: tint('#e3c341'), pulse: 0.8 }),
  epic: Object.freeze({ intensity: 0.75, radius: 0.65, color: tint('#9b59d0'), pulse: 1.0 }),
  set: Object.freeze({ intensity: 0.85, radius: 0.7, color: tint('#2ecc71'), pulse: 1.0 }),
  unique: Object.freeze({ intensity: 0.95, radius: 0.8, color: tint('#d4a017'), pulse: 1.2 }),
  legendary: Object.freeze({ intensity: 1, radius: 0.9, color: tint('#e06a1b'), pulse: 1.4 }),
});

/** 등급/rarity의 오라 사본. 알 수 없는 등급은 common 오라(강도 0). */
export function auraForGrade(rawGrade) {
  const rarity = normalizeRarity(rawGrade) || 'common';
  const a = AURA_BY_RARITY[rarity];
  return Object.freeze({
    rarity, intensity: a.intensity, radius: a.radius, pulse: a.pulse,
    color: a.color, enabled: a.intensity > 0,
  });
}

/* ── 직업별 형태 프리셋 ───────────────────────────────────── */
// 소켓 종류(kind) × 직업 → 형태. 등급은 크기/장식/재질/발광으로만 차등한다.
const SHAPES = Object.freeze({
  helmet: Object.freeze({ warrior: 'great_helm', mage: 'hood', rogue: 'shadow_cowl', ranger: 'feather_hood' }),
  pauldron: Object.freeze({ warrior: 'plate_pauldron', mage: 'rune_mantle', rogue: 'leather_pauldron', ranger: 'leaf_pauldron' }),
  weapon: Object.freeze({ warrior: 'sword', mage: 'staff', rogue: 'dagger', ranger: 'bow' }),
  shield: Object.freeze({ warrior: 'kite_shield', mage: 'spell_orb', rogue: 'offhand_dagger', ranger: 'buckler' }),
});
const GRADE_STYLE = Object.freeze({
  common: Object.freeze({ scale: 1, detail: 0, material: 'iron', emissive: 0 }),
  rare: Object.freeze({ scale: 1.08, detail: 1, material: 'steel', emissive: 0.25 }),
  legendary: Object.freeze({ scale: 1.18, detail: 2, material: 'gilded', emissive: 0.6 }),
});
// gloves에서 온 견갑은 armor보다 작게(장갑 연동 장식), offhand는 shield보다 작게.
const SLOT_SCALE = Object.freeze({ gloves: 0.85, offhand: 0.9 });

function buildPreset(socket, classId, grade) {
  const meta = SOCKET_META[socket];
  const shape = SHAPES[meta.kind][classId];
  const style = GRADE_STYLE[grade];
  return Object.freeze({
    id: `${classId}_${shape}_${grade}`,
    socket, kind: meta.kind, side: meta.side, classId, grade, shape,
    scale: style.scale, detail: style.detail, material: style.material, emissive: style.emissive,
    tint: GRADE_TINT[grade], trim: CLASS_ACCENT[classId],
    anchor: meta.anchor, rotation: meta.rotation,
  });
}

// 전체 카탈로그: 5소켓 × 4직업 × 3등급 = 60. 결정론적 순서(소켓→직업→등급).
export const PRESETS = Object.freeze(
  SOCKETS.flatMap((socket) => CLASSES.flatMap((classId) => GRADES.map((grade) => buildPreset(socket, classId, grade)))),
);
const PRESET_BY_KEY = new Map(PRESETS.map((p) => [`${p.socket}|${p.classId}|${p.grade}`, p]));

/** 프리셋 조회(엄격: 잘못된 소켓/직업/등급이면 null). 호환 rarity는 티어로 정규화해 찾는다. */
export function getPreset(socket, rawClass, rawGrade) {
  if (!SOCKETS.includes(socket)) return null;
  const classId = normalizeClass(rawClass);
  const grade = normalizeGrade(rawGrade);
  if (!classId || !grade) return null;
  return PRESET_BY_KEY.get(`${socket}|${classId}|${grade}`) || null;
}
/** 프리셋 목록 조회. 필터({socket, classId, grade})는 선택, 잘못된 필터 값은 빈 결과. */
export function listPresets(filter = {}) {
  const f = filter && typeof filter === 'object' ? filter : {};
  let out = [...PRESETS];
  if (f.socket !== undefined) out = SOCKETS.includes(f.socket) ? out.filter((p) => p.socket === f.socket) : [];
  if (f.classId !== undefined) {
    const c = normalizeClass(f.classId);
    out = c ? out.filter((p) => p.classId === c) : [];
  }
  if (f.grade !== undefined) {
    const g = normalizeGrade(f.grade);
    out = g ? out.filter((p) => p.grade === g) : [];
  }
  return Object.freeze(out);
}

/* ── 리졸버 ───────────────────────────────────────────────── */
const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const round4 = (v) => Math.round(v * 10000) / 10000;

function attachmentFor(item, slot, socket, classId, rarity, grade, mirrored) {
  const preset = PRESET_BY_KEY.get(`${socket}|${classId}|${grade}`);
  const customTint = parseTint(item.tint ?? item.color);
  const slotScale = SLOT_SCALE[slot] ?? 1;
  return Object.freeze({
    socket, slot, classId, grade, rarity,
    itemId: typeof item.id === 'string' ? item.id : null,
    presetId: preset.id, shape: preset.shape, kind: preset.kind, side: preset.side,
    scale: round4(preset.scale * slotScale),
    detail: preset.detail, material: preset.material, emissive: preset.emissive,
    tint: customTint || preset.tint, trim: preset.trim,
    aura: auraForGrade(rarity),
    anchor: preset.anchor, rotation: preset.rotation,
    mirrored: mirrored === true,
  });
}

/**
 * 단일 아이템 → 소켓 부착 목록(동결). armor/gloves는 양쪽 견갑 2개, ring/boots·잘못된 입력은 [].
 * item: {slot, grade|rarity, classId|class|job, id?, tint?|color?(hex|숫자)}
 * opts: {classId}가 item 직업보다 우선. 직업/등급을 알 수 없으면 warrior/common으로 흡수한다.
 */
export function resolveItem(item, opts = {}) {
  if (!isObj(item)) return Object.freeze([]);
  const slot = normalizeSlot(item.slot);
  if (!slot || SLOT_TO_SOCKETS[slot].length === 0) return Object.freeze([]);
  const o = isObj(opts) ? opts : {};
  const classId = normalizeClass(o.classId ?? o.class ?? item.classId ?? item.class ?? item.job) || 'warrior';
  const rarity = normalizeRarity(item.rarity ?? item.grade) || 'common';
  const grade = RARITY_TO_GRADE[rarity];
  return Object.freeze(SLOT_TO_SOCKETS[slot].map(
    (socket) => attachmentFor(item, slot, socket, classId, rarity, grade, false),
  ));
}

/**
 * 장착 맵 전체 → 5소켓 최종 부착 상태.
 * equipped: {weapon:item, helmet:item, armor:item, gloves:item, ring:item, boots:item, shield?/offhand?}
 *           또는 아이템 배열. opts: {classId} 또는 직업 문자열.
 * 경합(armor vs gloves, shield vs offhand): 오라 강도 높은 쪽, 동률이면 armor/shield 우선.
 * rogue는 왼손이 비면 무기 단검을 L_ShieldSocket에 미러링한다(쌍단검).
 * 반환: {classId, sockets:{소켓:부착|null}, attachments:[소켓순], unmapped:[ring/boots 등], ignored:[잘못된 슬롯 키]}
 */
export function resolveEquipment(equipped, opts = {}) {
  const o = typeof opts === 'string' ? { classId: opts } : (isObj(opts) ? opts : {});
  const classId = normalizeClass(o.classId ?? o.class) || 'warrior';

  // 입력 형태 정규화(원본은 건드리지 않는다). 슬롯 키 순서와 무관하게 결정론 보장.
  const entries = []; // [slotKey, item]
  if (Array.isArray(equipped)) {
    for (const item of equipped) if (isObj(item)) entries.push([item.slot, item]);
  } else if (isObj(equipped)) {
    for (const key of Object.keys(equipped)) {
      const item = equipped[key];
      if (item === null || item === undefined) continue;
      entries.push([key, isObj(item) && item.slot === undefined ? { ...item, slot: key } : item]);
    }
  }

  const candidates = new Map(SOCKETS.map((s) => [s, []]));
  const unmapped = [];
  const ignored = [];
  for (const [rawSlot, item] of entries) {
    const slot = normalizeSlot(rawSlot) || (isObj(item) ? normalizeSlot(item.slot) : null);
    if (!slot || !isObj(item)) { ignored.push(String(rawSlot)); continue; }
    if (SLOT_TO_SOCKETS[slot].length === 0) { if (!unmapped.includes(slot)) unmapped.push(slot); continue; }
    for (const att of resolveItem({ ...item, slot }, { classId })) candidates.get(att.socket).push(att);
  }

  const sockets = {};
  for (const socket of SOCKETS) {
    const list = candidates.get(socket);
    list.sort((a, b) => (b.aura.intensity - a.aura.intensity)
      || ((SLOT_PRIORITY[b.slot] ?? 0) - (SLOT_PRIORITY[a.slot] ?? 0))
      || (a.slot < b.slot ? -1 : a.slot > b.slot ? 1 : 0));
    sockets[socket] = list.length ? list[0] : null;
  }

  // rogue 쌍단검: 왼손이 비어 있을 때만 무기 단검을 미러링한다.
  if (classId === 'rogue' && sockets.R_SwordSocket && !sockets.L_ShieldSocket) {
    const w = sockets.R_SwordSocket;
    const preset = PRESET_BY_KEY.get(`L_ShieldSocket|rogue|${w.grade}`);
    sockets.L_ShieldSocket = Object.freeze({
      ...w, socket: 'L_ShieldSocket', side: 'left', mirrored: true,
      presetId: preset.id, shape: preset.shape, kind: preset.kind,
      anchor: preset.anchor, rotation: preset.rotation,
    });
  }

  const attachments = SOCKETS.map((s) => sockets[s]).filter(Boolean);
  return Object.freeze({
    classId,
    sockets: Object.freeze(sockets),
    attachments: Object.freeze(attachments),
    unmapped: Object.freeze([...unmapped].sort()),
    ignored: Object.freeze([...ignored].sort()),
  });
}
