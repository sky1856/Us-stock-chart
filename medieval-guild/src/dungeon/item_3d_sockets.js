// item_3d_sockets.js — CC1: 다크초코 3D 엔진 v4.1 장비 소켓 프리셋 리졸버 (뮤즈)
// 순수 ES module. DOM·Math.random·타이머·네트워크 금지. 입력 무변경, 결정론.
// 실제 3D 렌더는 엔진 측 책임이며, 이 모듈은 소켓별 프리셋 데이터만 반환한다.
// 은화/가격 계산 없음(소수 은화 보존 규칙과 무관하게 통화 수치를 만들지 않는다).
//
// 본편(main c162c81) 표기 확인 결과:
//  - 직업(charselect.js): warrior / mage / rogue / ranger
//    별칭 수용: ash_knight→warrior, flame_mage·fire_mage→mage,
//               shadow_assassin→rogue, archer→ranger (hero_classes.js 표기 포함)
//  - 던전 슬롯(schema.js DUNGEON_SLOTS): weapon / helmet / armor / gloves / ring / boots
//    shield 슬롯은 본편 장착 대상이 아니며 normalizeDungeon()이 버린다(DOT #158 반례).
//    따라서 본편 검증 범위는 4소켓(투구·양견갑·무기)이고 L_ShieldSocket은 엔진 프리뷰다.
//  - 본편 인벤토리 인스턴스는 {uid,itemId,lv?}만 저장될 수 있어 등급이 없다.
//    이때는 rules.js DUNGEON_GEAR/getDungeonGear 같은 카탈로그를 주입해
//    itemId→grade/slot/name을 해석해야 하며, 카탈로그 없이는 일반 등급으로 가정하지 않는다.
//    전설 아이템 슬롯(items_legendary.js SLOTS): weapon / helm / armor / gloves / boots / amulet / ring
//  - 등급(items_legendary.js RARITIES): common(일반) / magic(마법) / rare(희귀) /
//    epic(영웅) / legendary(전설), 세트는 setId로 표기.
//    이 모듈의 정규 등급은 normal/magic/rare/legendary/set이며
//    common→normal, fine(gear.js)→magic, epic은 rare와 legendary 사이 강도로 수용한다.

export const ITEM_3D_SOCKETS_SOURCE = 'item_3d_sockets';

// 다크초코 3D 엔진 v4.1 고정 소켓 5종 (이름 변경 금지: 엔진 본 노드명과 1:1)
export const SOCKETS = Object.freeze([
  'HelmetSocket',
  'L_PauldronSocket',
  'R_PauldronSocket',
  'R_SwordSocket',
  'L_ShieldSocket',
]);

// 빈 장비의 명시적 기본값: 모든 소켓 null (기본 메시를 임의로 씌우지 않는다)
export const EMPTY_SOCKETS = Object.freeze({
  HelmetSocket: null,
  L_PauldronSocket: null,
  R_PauldronSocket: null,
  R_SwordSocket: null,
  L_ShieldSocket: null,
});

// 본편 장착 슬롯(schema.js DUNGEON_SLOTS와 동일). shield는 여기 없다.
export const MAIN_EQUIP_SLOTS = Object.freeze(['weapon', 'helmet', 'armor', 'gloves', 'ring', 'boots']);
// 본편 장착으로 실제 채워지는 소켓 4종 = 현재 검증 범위.
export const VERIFIED_MAIN_SOCKETS = Object.freeze([
  'HelmetSocket', 'L_PauldronSocket', 'R_PauldronSocket', 'R_SwordSocket',
]);
// 엔진 프리뷰 전용 소켓: 본편 방패 장착·저장·3D 렌더는 미검증이다.
export const ENGINE_PREVIEW_SOCKETS = Object.freeze(['L_ShieldSocket']);
export const SOCKET_SCOPE = Object.freeze({
  HelmetSocket: 'main', L_PauldronSocket: 'main', R_PauldronSocket: 'main',
  R_SwordSocket: 'main', L_ShieldSocket: 'engine_preview',
});
const RESULT_SCOPE = Object.freeze({
  mainEquipSlots: MAIN_EQUIP_SLOTS,
  verifiedMainSockets: VERIFIED_MAIN_SOCKETS,
  verifiedSocketCount: VERIFIED_MAIN_SOCKETS.length,
  enginePreviewSockets: ENGINE_PREVIEW_SOCKETS,
  previewSocketCount: ENGINE_PREVIEW_SOCKETS.length,
  shieldMainEquip: false,
});

export const CLASS_IDS = Object.freeze(['warrior', 'mage', 'rogue', 'ranger']);

const CLASS_ALIASES = Object.freeze({
  warrior: 'warrior', ash_knight: 'warrior', knight: 'warrior', '전사': 'warrior', '잿빛 기사': 'warrior',
  mage: 'mage', flame_mage: 'mage', fire_mage: 'mage', wizard: 'mage', '마법사': 'mage', '화염 마법사': 'mage', '화염술사': 'mage',
  rogue: 'rogue', shadow_assassin: 'rogue', assassin: 'rogue', '암살자': 'rogue', '그림자 암살자': 'rogue',
  ranger: 'ranger', archer: 'ranger', hunter: 'ranger', '궁수': 'ranger', '바람의 사냥꾼': 'ranger',
});

// 정규 등급 5단계. auraIntensity는 단조 증가(0 → 1). 색상은 본편 RARITIES 색상 재사용,
// 세트만 디아블로식 녹색(#2ee6a8)을 쓴다.
export const RARITY_AURA = Object.freeze({
  normal: Object.freeze({ id: 'normal', name: '일반', tier: 0, color: '#b8b8b8', auraIntensity: 0, auraRadius: 0 }),
  magic: Object.freeze({ id: 'magic', name: '마법', tier: 1, color: '#4da3ff', auraIntensity: 0.25, auraRadius: 0.35 }),
  rare: Object.freeze({ id: 'rare', name: '희귀', tier: 2, color: '#ffd94d', auraIntensity: 0.5, auraRadius: 0.55 }),
  legendary: Object.freeze({ id: 'legendary', name: '전설', tier: 3, color: '#ff8c2e', auraIntensity: 0.85, auraRadius: 0.85 }),
  set: Object.freeze({ id: 'set', name: '세트', tier: 4, color: '#2ee6a8', auraIntensity: 1, auraRadius: 1 }),
});

// 본편 epic(영웅)은 정규 5단계에 없지만 거부하지 않고 rare<epic<legendary 강도로 수용한다.
const EPIC_AURA = Object.freeze({ id: 'epic', name: '영웅', tier: 2.5, color: '#c05cff', auraIntensity: 0.65, auraRadius: 0.7 });

const RARITY_ALIASES = Object.freeze({
  normal: 'normal', common: 'normal', '일반': 'normal',
  magic: 'magic', fine: 'magic', '마법': 'magic',
  rare: 'rare', '희귀': 'rare',
  epic: 'epic', '영웅': 'epic',
  legendary: 'legendary', legend: 'legendary', relic: 'legendary', '전설': 'legendary',
  set: 'set', '세트': 'set',
});

// 장비 슬롯 → 소켓. armor는 양쪽 견갑에 같은 아이템을 미러링한다.
// gloves/boots/ring/amulet/wagon/relic은 본편에 있으나 3D 소켓이 없어 knownNoSocket으로 분리한다.
export const SLOT_TO_SOCKETS = Object.freeze({
  helmet: Object.freeze(['HelmetSocket']),
  helm: Object.freeze(['HelmetSocket']),
  head: Object.freeze(['HelmetSocket']),
  armor: Object.freeze(['L_PauldronSocket', 'R_PauldronSocket']),
  chest: Object.freeze(['L_PauldronSocket', 'R_PauldronSocket']),
  pauldron: Object.freeze(['L_PauldronSocket', 'R_PauldronSocket']),
  shoulders: Object.freeze(['L_PauldronSocket', 'R_PauldronSocket']),
  weapon: Object.freeze(['R_SwordSocket']),
  mainhand: Object.freeze(['R_SwordSocket']),
  main_hand: Object.freeze(['R_SwordSocket']),
  sword: Object.freeze(['R_SwordSocket']),
  shield: Object.freeze(['L_ShieldSocket']),
  offhand: Object.freeze(['L_ShieldSocket']),
  off_hand: Object.freeze(['L_ShieldSocket']),
});

const KNOWN_NO_SOCKET_SLOTS = new Set([
  'gloves', 'boots', 'ring', 'amulet', 'necklace', 'belt', 'wagon', 'relic', 'charm',
]);

const SLOT_CANONICAL = Object.freeze({
  helm: 'helmet', head: 'helmet', chest: 'armor', pauldron: 'armor', shoulders: 'armor',
  mainhand: 'weapon', main_hand: 'weapon', sword: 'weapon',
  offhand: 'shield', off_hand: 'shield',
});

// 직업별 외형 프리셋: 소켓별 메시/기본 색조/스케일. 등급 색조(trim)와 오라는 리졸버가 얹는다.
// attach 오프셋은 엔진 본 로컬 좌표(미터) 가설값이며 실제 렌더 검증 전이다.
const P = (meshId, baseTint, scale, position, rotationEuler) => Object.freeze({
  meshId, baseTint, scale,
  attach: Object.freeze({ position: Object.freeze(position), rotationEuler: Object.freeze(rotationEuler) }),
});

export const CLASS_PRESETS = Object.freeze({
  warrior: Object.freeze({
    label: '전사',
    sockets: Object.freeze({
      HelmetSocket: P('warrior_great_helm', '#8a8f98', 1, [0, 0.02, 0], [0, 0, 0]),
      L_PauldronSocket: P('warrior_plate_pauldron_l', '#7d838d', 1.1, [-0.04, 0, 0], [0, 0, 0.08]),
      R_PauldronSocket: P('warrior_plate_pauldron_r', '#7d838d', 1.1, [0.04, 0, 0], [0, 0, -0.08]),
      R_SwordSocket: P('warrior_longsword', '#c9ced6', 1, [0, 0, 0], [0, 0, 0]),
      L_ShieldSocket: P('warrior_tower_shield', '#6e5540', 1, [0, 0, 0.03], [0, 0.15, 0]),
    }),
  }),
  mage: Object.freeze({
    label: '마법사',
    sockets: Object.freeze({
      HelmetSocket: P('mage_ember_circlet', '#5a3a6e', 0.85, [0, 0.05, 0], [0, 0, 0]),
      L_PauldronSocket: P('mage_robe_mantle_l', '#4a2f5e', 0.8, [-0.03, 0, 0], [0, 0, 0.05]),
      R_PauldronSocket: P('mage_robe_mantle_r', '#4a2f5e', 0.8, [0.03, 0, 0], [0, 0, -0.05]),
      R_SwordSocket: P('mage_flame_staff', '#7a4a2b', 1.05, [0, 0, 0], [0, 0, 0]),
      L_ShieldSocket: P('mage_focus_orb', '#ff7a3c', 0.6, [0, 0.04, 0.02], [0, 0, 0]),
    }),
  }),
  rogue: Object.freeze({
    label: '암살자',
    sockets: Object.freeze({
      HelmetSocket: P('rogue_shadow_hood', '#2e3138', 0.9, [0, 0.01, 0], [0, 0, 0]),
      L_PauldronSocket: P('rogue_leather_pauldron_l', '#3a3f47', 0.85, [-0.03, 0, 0], [0, 0, 0.1]),
      R_PauldronSocket: P('rogue_leather_pauldron_r', '#3a3f47', 0.85, [0.03, 0, 0], [0, 0, -0.1]),
      R_SwordSocket: P('rogue_shadow_dagger', '#9aa3ad', 0.7, [0, 0, 0], [0, 0, 0]),
      L_ShieldSocket: P('rogue_buckler', '#4c4238', 0.7, [0, 0, 0.02], [0, 0.2, 0]),
    }),
  }),
  ranger: Object.freeze({
    label: '궁수',
    sockets: Object.freeze({
      HelmetSocket: P('ranger_wind_hood', '#3f5a3a', 0.9, [0, 0.01, 0], [0, 0, 0]),
      L_PauldronSocket: P('ranger_leaf_pauldron_l', '#47663f', 0.9, [-0.03, 0, 0], [0, 0, 0.06]),
      R_PauldronSocket: P('ranger_leaf_pauldron_r', '#47663f', 0.9, [0.03, 0, 0], [0, 0, -0.06]),
      R_SwordSocket: P('ranger_longbow', '#6e4f30', 1.1, [0, 0, 0], [0, 0, 0]),
      L_ShieldSocket: P('ranger_quiver', '#5d4630', 0.8, [0, 0, 0.02], [0.1, 0, 0]),
    }),
  }),
});

const isPlainishObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const safeGet = (obj, key) => { try { return obj[key]; } catch { return undefined; } };
const cleanId = (v) => (typeof v === 'string' && v.trim() !== '' ? v.trim() : null);

export function normalizeClassId(input) {
  if (typeof input !== 'string') return null;
  return CLASS_ALIASES[input.trim().toLowerCase()] || CLASS_ALIASES[input.trim()] || null;
}

export function normalizeRarity(input) {
  if (typeof input !== 'string') return null;
  return RARITY_ALIASES[input.trim().toLowerCase()] || RARITY_ALIASES[input.trim()] || null;
}

function auraFor(rarityId) {
  if (rarityId === 'epic') return EPIC_AURA;
  return RARITY_AURA[rarityId] || null;
}

const num = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);
const clampInt = (v, lo, hi) => Math.max(lo, Math.min(hi, Math.floor(num(v))));
const strList = (v, cap) => (Array.isArray(v) ? v.filter((x) => typeof x === 'string' && x.trim()).map((x) => x.trim()).slice(0, cap) : []);
function visualOptionsOf(raw) {
  const affixes = (Array.isArray(safeGet(raw, 'affixes')) ? safeGet(raw, 'affixes') : [])
    .filter((a) => isPlainishObject(a)).slice(0, 8)
    .map((a) => Object.freeze({ id: cleanId(safeGet(a, 'id')), stat: cleanId(safeGet(a, 'stat')), value: num(safeGet(a, 'value')) }));
  const orbs = isPlainishObject(safeGet(raw, 'orbs')) ? safeGet(raw, 'orbs') : {};
  const orbMods = (Array.isArray(safeGet(orbs, 'mods')) ? safeGet(orbs, 'mods') : [])
    .filter((m) => isPlainishObject(m)).slice(0, 8)
    .map((m) => Object.freeze({ id: cleanId(safeGet(m, 'id')), stat: cleanId(safeGet(m, 'stat')), value: num(safeGet(m, 'value')) }));
  const gems = strList(safeGet(raw, 'sockets'), 4);
  const runes = [...strList(safeGet(raw, 'runes'), 2), ...strList(safeGet(raw, 'b6Socketed'), 4)];
  const lv = clampInt(safeGet(raw, 'lv') ?? safeGet(raw, 'level'), 0, 99);
  const enchantLevel = clampInt(safeGet(raw, 'enchantLevel'), 0, 10);
  // 옵션은 외형 강도로만 반영(전투 수치 재계산 아님), 상한으로 등급 위계 보존
  const optionBoost = Math.round(Math.min(0.12,
    Math.min(0.08, affixes.length * 0.02) + Math.min(0.04, gems.length * 0.02)
    + Math.min(0.045, orbMods.length * 0.015) + Math.min(0.05, enchantLevel * 0.005)
    + Math.min(0.03, lv * 0.003)) * 10000) / 10000;
  return Object.freeze({
    affixes: Object.freeze(affixes), orbMods: Object.freeze(orbMods),
    gems: Object.freeze(gems), runes: Object.freeze(runes),
    lv, enchantLevel, socketCount: clampInt(safeGet(raw, 'socketCount'), 0, 4),
    runewordId: cleanId(safeGet(raw, 'runewordId')),
    optionBoost,
  });
}
const EMPTY_OPTIONS = visualOptionsOf({});

// 카탈로그 주입 경계: getDungeonGear 같은 함수, DUNGEON_GEAR 같은 배열,
// id→항목 객체/Map을 모두 받는다. 반환 lookup(itemId) → {entry}|{error}|null(없음).
function buildCatalogLookup(opts) {
  const o = isPlainishObject(opts) ? opts : {};
  const src = safeGet(o, 'catalog') ?? safeGet(o, 'catalogById')
    ?? safeGet(o, 'getCatalogItem') ?? safeGet(o, 'getDungeonGear');
  if (src === undefined || src === null) return null;
  if (typeof src === 'function') {
    return (itemId) => {
      let entry;
      try { entry = src(itemId); } catch { return { error: 'catalog_error' }; }
      return entry === null || entry === undefined ? null : { entry };
    };
  }
  if (Array.isArray(src)) {
    const map = new Map();
    for (const entry of src) {
      if (!isPlainishObject(entry)) continue;
      const id = cleanId(safeGet(entry, 'id')) || cleanId(safeGet(entry, 'itemId'));
      if (!id) continue;
      const prev = map.get(id);
      map.set(id, prev ? { error: 'duplicate_catalog_id' } : { entry });
    }
    return (itemId) => map.get(itemId) || null;
  }
  if (src instanceof Map) {
    return (itemId) => {
      const entry = src.get(itemId);
      return entry === null || entry === undefined ? null : { entry };
    };
  }
  if (isPlainishObject(src)) {
    return (itemId) => {
      if (!Object.prototype.hasOwnProperty.call(src, itemId)) return null;
      const entry = safeGet(src, itemId);
      return entry === null || entry === undefined ? null : { entry };
    };
  }
  return () => ({ error: 'catalog_error' });
}

// 아이템 1건을 정규화한다. 실패 시 { error } 반환(예외 없음).
// catalogCtx: { lookup, required } — required면 등급 미상 아이템을 가정 없이 거부한다.
function normalizeItem(raw, slotKey, catalogCtx) {
  // 세이브 스키마(schema.js)는 equipped 값이 uid 문자열일 수 있다.
  // 인벤토리 경계에서는 호출 측이 먼저 인스턴스로 풀며, 여기 남은 문자열은
  // 직접 입력 경계라 normal로 가정하되 rarityAssumed로 명시한다.
  if (typeof raw === 'string') {
    const id = cleanId(raw);
    if (!id) return { error: 'empty_item_id' };
    return { item: { id, uid: id, templateId: null, name: null, rarity: 'normal', rarityAssumed: true, raritySource: 'assumed', setId: null, twoHanded: false, visualOptions: EMPTY_OPTIONS } };
  }
  if (!isPlainishObject(raw)) return { error: 'item_not_object' };

  const baseObj = isPlainishObject(safeGet(raw, 'base')) ? safeGet(raw, 'base') : {};
  const declaredSlot = cleanId(safeGet(raw, 'slot')) || cleanId(safeGet(baseObj, 'slot'));
  if (declaredSlot) {
    const canon = (s) => SLOT_CANONICAL[s.toLowerCase()] || s.toLowerCase();
    if (canon(declaredSlot) !== canon(slotKey)) return { error: 'slot_mismatch' };
  }

  const setId = cleanId(safeGet(raw, 'setId'));
  const orbsObj = isPlainishObject(safeGet(raw, 'orbs')) ? safeGet(raw, 'orbs') : {};
  const instanceRarity = safeGet(raw, 'rarity') ?? safeGet(raw, 'grade') ?? safeGet(baseObj, 'rarity');
  const rawRarity = instanceRarity ?? safeGet(orbsObj, 'rarity');
  let rarity = null;
  let rarityAssumed = false;
  let raritySource = null;
  let catalogEntry = null;
  if (rawRarity !== undefined && rawRarity !== null) {
    rarity = normalizeRarity(rawRarity);
    if (!rarity) return { error: 'unknown_rarity' };
    raritySource = instanceRarity !== undefined && instanceRarity !== null ? 'instance' : 'orbs';
    // 본편 표기: 세트 아이템은 등급 + setId 병기. 외형 오라는 세트가 최상위라 set으로 승격한다.
    if (setId) { rarity = 'set'; raritySource = 'set'; }
  } else if (setId) {
    rarity = 'set';
    raritySource = 'set';
  } else if (catalogCtx && catalogCtx.lookup) {
    // uid/itemId/lv만 저장된 본편 인스턴스: 카탈로그 등급을 함께 해석한다(DOT #158).
    const catalogId = cleanId(safeGet(raw, 'itemId')) || cleanId(safeGet(raw, 'templateId'));
    if (!catalogId) return { error: 'catalog_id_missing' };
    const hit = catalogCtx.lookup(catalogId);
    if (!hit) return { error: 'unknown_catalog_item' };
    if (hit.error) return { error: hit.error };
    catalogEntry = hit.entry;
    if (!isPlainishObject(catalogEntry)) return { error: 'catalog_error' };
    const entryId = cleanId(safeGet(catalogEntry, 'id')) || cleanId(safeGet(catalogEntry, 'itemId'));
    if (entryId && entryId !== catalogId) return { error: 'catalog_id_mismatch' };
    const entrySlot = cleanId(safeGet(catalogEntry, 'slot'));
    if (entrySlot) {
      const canon = (s) => SLOT_CANONICAL[s.toLowerCase()] || s.toLowerCase();
      if (canon(entrySlot) !== canon(slotKey)) return { error: 'catalog_slot_mismatch' };
    }
    rarity = normalizeRarity(safeGet(catalogEntry, 'grade') ?? safeGet(catalogEntry, 'rarity'));
    if (!rarity) return { error: 'unknown_catalog_grade' };
    raritySource = 'catalog';
  } else if (catalogCtx && catalogCtx.required) {
    // 본편/인벤토리 경계에서는 카탈로그 없이 일반 등급으로 가정하지 않는다.
    return { error: 'catalog_required' };
  } else {
    rarity = 'normal';
    rarityAssumed = true;
    raritySource = 'assumed';
  }

  const hands = safeGet(raw, 'hands') ?? safeGet(baseObj, 'hands')
    ?? (catalogEntry ? safeGet(catalogEntry, 'hands') : undefined);
  const twoHanded = safeGet(raw, 'twoHanded') === true || safeGet(baseObj, 'twoHanded') === true
    || safeGet(raw, 'twoHand') === true || safeGet(baseObj, 'twoHand') === true
    || (catalogEntry !== null && (safeGet(catalogEntry, 'twoHanded') === true || safeGet(catalogEntry, 'twoHand') === true))
    || hands === 2;

  return {
    item: {
      id: cleanId(safeGet(raw, 'uid')) || cleanId(safeGet(raw, 'id')) || cleanId(safeGet(raw, 'itemId')),
      uid: cleanId(safeGet(raw, 'uid')),
      templateId: cleanId(safeGet(raw, 'templateId')) || cleanId(safeGet(raw, 'itemId')),
      name: cleanId(safeGet(raw, 'name')) || (catalogEntry ? cleanId(safeGet(catalogEntry, 'name')) : null),
      rarity,
      rarityAssumed,
      raritySource,
      setId,
      twoHanded,
      visualOptions: visualOptionsOf(raw),
    },
  };
}

function buildPreset(socket, classId, item, originSlot) {
  const base = CLASS_PRESETS[classId].sockets[socket];
  const aura = auraFor(item.rarity);
  // 출처 태그: 같은 아이템이 양쪽 견갑 등 여러 소켓에 미러링돼도 오라 합산에서 1회만 센다.
  const sourceKey = `${ITEM_3D_SOCKETS_SOURCE}:${originSlot}:${item.id || 'anonymous'}:${item.rarity}`;
  return Object.freeze({
    socket,
    scope: SOCKET_SCOPE[socket],
    mainVerified: SOCKET_SCOPE[socket] === 'main',
    classId,
    meshId: base.meshId,
    baseTint: base.baseTint,
    trimTint: aura.color,
    scale: base.scale,
    attach: Object.freeze({
      position: Object.freeze([...base.attach.position]),
      rotationEuler: Object.freeze([...base.attach.rotationEuler]),
    }),
    itemId: item.id,
    uid: item.uid || null,
    templateId: item.templateId || null,
    name: item.name || null,
    visualOptions: item.visualOptions || EMPTY_OPTIONS,
    originSlot,
    rarity: item.rarity,
    rarityAssumed: item.rarityAssumed,
    raritySource: item.raritySource || null,
    setId: item.setId,
    twoHanded: item.twoHanded,
    aura: Object.freeze({
      color: aura.color,
      intensity: Math.min(1, Math.round((aura.auraIntensity + (item.visualOptions?.optionBoost || 0)) * 10000) / 10000),
      baseIntensity: aura.auraIntensity,
      optionBoost: item.visualOptions?.optionBoost || 0,
      radius: Math.min(1, aura.auraRadius + (item.visualOptions?.optionBoost || 0) / 2),
      source: ITEM_3D_SOCKETS_SOURCE,
      sourceKey,
    }),
  });
}

// 단일 소켓 프리셋. 알 수 없는 소켓/직업/등급이면 null(예외 없음).
// L_ShieldSocket 프리셋은 scope:'engine_preview'로 표시된다(본편 검증 아님).
export function resolveSocketPreset(socket, rawItem, classInput, opts) {
  if (!SOCKETS.includes(socket)) return null;
  const classId = normalizeClassId(classInput);
  if (!classId || rawItem === null || rawItem === undefined) return null;
  const originSlot = Object.keys(SLOT_TO_SOCKETS).find((s) => SLOT_TO_SOCKETS[s].includes(socket));
  const lookup = buildCatalogLookup(opts);
  const { item, error } = normalizeItem(rawItem, originSlot, { lookup, required: lookup !== null });
  if (error) return null;
  return buildPreset(socket, classId, item, originSlot);
}

/**
 * 장착 장비 맵(슬롯→아이템)을 5소켓 프리셋으로 변환한다.
 * @param {object|null|undefined} equipped 예: { helmet:{id,rarity}, weapon:{id,grade,twoHanded}, shield:{...} }
 * @param {object} [opts] { classId, inventory, catalog|getDungeonGear, mainBoundary }
 *  - catalog: getDungeonGear 함수 / DUNGEON_GEAR 배열 / id→항목 객체·Map.
 *    uid/itemId/lv만 있는 인스턴스의 등급·슬롯·이름을 여기서 해석한다.
 *  - mainBoundary: 본편 장착 슬롯(MAIN_EQUIP_SLOTS)만 처리한다. shield 등
 *    본편에 없는 슬롯은 normalizeDungeon()처럼 버리고 suppressed에 기록해
 *    L_ShieldSocket이 채워진 것처럼 보이지 않게 한다(엔진 프리뷰와 구분).
 * @returns {{ok:boolean, classId:string|null, sockets:object, aura:object, scope:object,
 *            emptySockets:string[], knownNoSocket:string[], rejected:object[], suppressed:object[]}}
 *  - scope.verifiedMainSockets(4종)가 현재 검증 범위, L_ShieldSocket은 엔진 프리뷰다.
 *  - 빈 슬롯 소켓은 null이며 emptySockets에 나열된다.
 *  - 양손무기면 L_ShieldSocket은 null로 강제되고 방패 아이템은 suppressed에 기록된다.
 *  - 오염 입력(알 수 없는 슬롯/등급, 슬롯 불일치, 비객체 아이템 등)은 예외 없이 rejected로 거부된다.
 *  - aura는 출처(sourceKey) 중복을 제거한 뒤 최대 강도 1건 + 세트 2피스 이상 보너스(1회, 상한 1).
 *    같은 아이템을 여러 슬롯에 중복 장착해도 오라가 가산되지 않는다.
 */
function indexInventory(inventory) {
  const map = new Map();
  if (!Array.isArray(inventory)) return map;
  for (const it of inventory) {
    if (!isPlainishObject(it)) continue;
    const uid = cleanId(safeGet(it, 'uid'));
    if (!uid) continue;
    const prev = map.get(uid);
    map.set(uid, prev ? { item: prev.item, count: prev.count + 1 } : { item: it, count: 1 });
  }
  return map;
}

export function resolveItem3dSockets(equipped, opts) {
  const rejected = [];
  const suppressed = [];
  const knownNoSocket = [];
  const sockets = { ...EMPTY_SOCKETS };

  const rawClass = isPlainishObject(opts) ? safeGet(opts, 'classId') ?? safeGet(opts, 'class') : undefined;
  const classId = rawClass === undefined || rawClass === null ? 'warrior' : normalizeClassId(rawClass);
  if (!classId) {
    return Object.freeze({
      ok: false, classId: null, scope: RESULT_SCOPE, sockets: Object.freeze(sockets),
      aura: Object.freeze({ color: null, intensity: 0, radius: 0, source: ITEM_3D_SOCKETS_SOURCE, contributors: Object.freeze([]) }),
      emptySockets: Object.freeze([...SOCKETS]),
      knownNoSocket: Object.freeze([]),
      rejected: Object.freeze([Object.freeze({ slot: null, reason: 'unknown_class' })]),
      suppressed: Object.freeze([]),
    });
  }

  if (equipped !== null && equipped !== undefined && !isPlainishObject(equipped)) {
    rejected.push(Object.freeze({ slot: null, reason: 'equipped_not_object' }));
  } else if (isPlainishObject(equipped)) {
    // 결정론: 입력 키 순서와 무관하게 슬롯 정규 순서로 처리한다.
    const entries = [];
    let keys = [];
    try { keys = Object.keys(equipped); } catch { keys = []; }
    for (const key of keys) {
      if (key === '__proto__' || key === 'constructor' || key === 'prototype') {
        rejected.push(Object.freeze({ slot: key, reason: 'polluted_key' }));
        continue;
      }
      const slotKey = key.trim().toLowerCase();
      const raw = safeGet(equipped, key);
      if (raw === null || raw === undefined) continue; // 빈 슬롯
      // 본편 경계: normalizeDungeon()은 DUNGEON_SLOTS 밖 키(shield 포함)를 버린다.
      // JSON 복제만으로는 드러나지 않는 차이라 여기서도 같은 규칙으로 버리고 기록한다.
      if (isPlainishObject(opts) && safeGet(opts, 'mainBoundary') === true
        && !MAIN_EQUIP_SLOTS.includes(slotKey)) {
        suppressed.push(Object.freeze({
          slot: slotKey, reason: 'not_main_equip_slot', scope: 'engine_preview',
        }));
        continue;
      }
      if (KNOWN_NO_SOCKET_SLOTS.has(slotKey)) { knownNoSocket.push(slotKey); continue; }
      if (!SLOT_TO_SOCKETS[slotKey]) {
        rejected.push(Object.freeze({ slot: key, reason: 'unknown_slot' }));
        continue;
      }
      entries.push([slotKey, raw]);
    }
    const order = ['helmet', 'helm', 'head', 'armor', 'chest', 'pauldron', 'shoulders',
      'weapon', 'mainhand', 'main_hand', 'sword', 'shield', 'offhand', 'off_hand'];
    entries.sort((a, b) => order.indexOf(a[0]) - order.indexOf(b[0]));

    const filledBy = {}; // socket -> originSlot (별칭 슬롯 중복 장착 시 먼저 온 정규 슬롯 우선)
    const inventory = isPlainishObject(opts) ? safeGet(opts, 'inventory') : undefined;
    const invIndex = Array.isArray(inventory) ? indexInventory(inventory) : null;
    // 인벤토리/본편 경계에서는 등급 미상(uid/itemId/lv만) 인스턴스를
    // 카탈로그로 해석하거나 거부한다. 일반 등급 가정은 직접 입력 경계 전용이다.
    const catalogCtx = {
      lookup: buildCatalogLookup(opts),
      required: invIndex !== null
        || (isPlainishObject(opts) && safeGet(opts, 'mainBoundary') === true),
    };
    const seenUids = new Map();
    let twoHandedWeapon = false;
    for (const [slotKey, rawInput] of entries) {
      let raw = rawInput;
      // 본편 경계: equipped 슬롯→UID 문자열은 inventory 인스턴스로 풀어야 등급·옵션이 반영된다.
      // inventory가 주어졌는데 못 풀면 일반 등급으로 가정하지 않고 거부(fail-closed).
      if (typeof raw === 'string' && invIndex) {
        const uid = cleanId(raw);
        const hit = uid ? invIndex.get(uid) : null;
        if (!hit) { rejected.push(Object.freeze({ slot: slotKey, reason: 'unresolved_uid', uid })); continue; }
        if (hit.count > 1) { rejected.push(Object.freeze({ slot: slotKey, reason: 'duplicate_inventory_uid', uid })); continue; }
        raw = hit.item;
      }
      const { item, error } = normalizeItem(raw, slotKey, catalogCtx);
      if (error) { rejected.push(Object.freeze({ slot: slotKey, reason: error })); continue; }
      const originSlot = SLOT_CANONICAL[slotKey] || slotKey;
      if (item.uid) {
        if (seenUids.has(item.uid) && seenUids.get(item.uid) !== originSlot) {
          rejected.push(Object.freeze({ slot: slotKey, reason: 'duplicate_equipped_uid', uid: item.uid }));
          continue;
        }
        seenUids.set(item.uid, originSlot);
      }
      if (originSlot === 'weapon' && item.twoHanded) twoHandedWeapon = true;
      for (const socket of SLOT_TO_SOCKETS[slotKey]) {
        if (filledBy[socket]) {
          rejected.push(Object.freeze({ slot: slotKey, reason: 'duplicate_socket', socket }));
          continue;
        }
        filledBy[socket] = originSlot;
        sockets[socket] = buildPreset(socket, classId, item, originSlot);
      }
    }

    if (twoHandedWeapon && sockets.L_ShieldSocket) {
      suppressed.push(Object.freeze({
        slot: 'shield', reason: 'two_handed_weapon',
        itemId: sockets.L_ShieldSocket.itemId,
      }));
      sockets.L_ShieldSocket = null;
    }
  }

  // 오라 집계: sourceKey 중복 제거(미러링/중복 장착 가산 차단) 후 최대 강도.
  const bySource = new Map();
  for (const socket of SOCKETS) {
    const preset = sockets[socket];
    if (!preset) continue;
    const prev = bySource.get(preset.aura.sourceKey);
    if (!prev || preset.aura.intensity > prev.intensity) bySource.set(preset.aura.sourceKey, preset);
  }
  const contributors = [...bySource.values()];
  let best = null;
  for (const preset of contributors) {
    if (!best || preset.aura.intensity > best.aura.intensity) best = preset;
  }
  // 세트 보너스: 같은 setId 서로 다른 originSlot 2개 이상일 때 1회만 +0.15 (상한 1).
  const setSlots = new Map();
  for (const preset of contributors) {
    if (!preset.setId) continue;
    if (!setSlots.has(preset.setId)) setSlots.set(preset.setId, new Set());
    setSlots.get(preset.setId).add(preset.originSlot);
  }
  const setBonusApplied = [...setSlots.values()].some((s) => s.size >= 2);
  const intensity = best
    ? Math.min(1, best.aura.intensity + (setBonusApplied && best.rarity !== 'set' ? 0.15 : 0))
    : 0;

  return Object.freeze({
    ok: rejected.length === 0,
    classId,
    scope: RESULT_SCOPE,
    sockets: Object.freeze(sockets),
    aura: Object.freeze({
      color: best ? best.aura.color : null,
      intensity,
      radius: best ? best.aura.radius : 0,
      source: ITEM_3D_SOCKETS_SOURCE,
      setBonusApplied,
      contributors: Object.freeze(contributors.map((p) => p.aura.sourceKey)),
    }),
    emptySockets: Object.freeze(SOCKETS.filter((s) => sockets[s] === null)),
    knownNoSocket: Object.freeze(knownNoSocket),
    rejected: Object.freeze(rejected),
    suppressed: Object.freeze(suppressed),
  });
}

/**
 * 본편 던전 상태 경계: state.rpg.dungeon({equipped: 슬롯→UID, inventory: 인스턴스[]})를
 * 그대로 받아 UID를 인벤토리 인스턴스로 해석한 뒤 소켓 프리셋을 반환한다.
 * 검증 범위는 본편 4소켓(scope.verifiedMainSockets)이며, shield 슬롯은
 * normalizeDungeon()과 같이 버려져 L_ShieldSocket은 null이다(엔진 프리뷰 구분).
 * 못 푸는 UID·중복 UID는 일반 등급으로 가정하지 않고 rejected로 거부한다.
 * uid/itemId/lv만 저장된 인스턴스는 opts.catalog(또는 getDungeonGear)로
 * 카탈로그 등급을 함께 해석해야 하며, 없으면 catalog_required로 거부한다.
 * 등급(rarity/orbs.rarity/setId/카탈로그 grade)과 옵션(affixes/sockets/orbs.mods/
 * runes/lv/enchant)이 각 소켓 프리셋의 rarity·visualOptions·aura에 반영된다.
 */
export function resolveItem3dSocketsFromDungeon(dungeon, opts) {
  const d = isPlainishObject(dungeon) ? dungeon : {};
  const o = isPlainishObject(opts) ? opts : {};
  return resolveItem3dSockets(safeGet(d, 'equipped') ?? null, {
    classId: safeGet(o, 'classId') ?? safeGet(o, 'class') ?? safeGet(d, 'classId') ?? safeGet(d, 'class'),
    inventory: Array.isArray(safeGet(d, 'inventory')) ? safeGet(d, 'inventory') : [],
    catalog: safeGet(o, 'catalog') ?? safeGet(o, 'catalogById')
      ?? safeGet(o, 'getCatalogItem') ?? safeGet(o, 'getDungeonGear'),
    mainBoundary: true,
  });
}
export const resolveEquippedUids = (equipped, inventory, opts) =>
  resolveItem3dSockets(equipped, {
    ...(isPlainishObject(opts) ? opts : {}),
    inventory: Array.isArray(inventory) ? inventory : [],
    mainBoundary: true,
  });
