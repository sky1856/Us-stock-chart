'use strict';
/**
 * unique_items_8pack_v1 — 희귀도 6단계 + 전설 속성 4개 + 유니크 8종 순수 로직.
 *
 * 희귀도 6단계: common(일반, 속성 0) / magic(마법, 1) / rare(희귀, 2) /
 *   epic(영웅, 3) / legendary(전설, 4) / unique(유니크, 고정 속성 4 + 고유 효과 1).
 * 전설은 정확히 속성 4개를 가지며, 유니크 8종도 고정 속성 4개 + 고유 효과 1개를
 * 가진다. 속성 수치는 정수(비율 스탯은 bp)로만 다루고, 굴림은 입력 seed 기반
 * 결정론 PRNG로만 한다(난수·시간·DOM·네트워크 없음).
 * 자원/골드 원장은 소유하지 않는다(입력에 원장 키가 있으면 거부).
 * fail-closed: 손상/위조 입력은 거부하고, 입력은 변형하지 않으며 반환은 동결한다.
 * 본편 배선/실기기 검증 없음 — 로컬 순수 로직 + QA 전용.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.UniqueItems8packV1 = api;
})(typeof self !== 'undefined' ? self : this, function () {
  const MODULE_ID = 'unique_items_8pack_v1';
  const VERSION = '1.0.0';
  const BLOCK_META = Object.freeze({
    id: MODULE_ID, version: VERSION, kind: 'pure-logic', deterministic: true,
    failClosed: true, dependencies: Object.freeze([]),
    rarityTiers: 6, legendaryAffixCount: 4, uniqueCount: 8,
    ownsResourceLedger: false,
  });

  // ── 희귀도 6단계 ─────────────────────────────────────────────────────
  // affixCount: 굴림 속성 수. unique는 굴림이 아니라 고정 속성 4 + 고유 효과 1.
  // dropWeightBp: 드랍 가중치표(합 10000bp). 실제 드랍 판정은 본체 몫.
  const RARITIES = Object.freeze([
    rar('common', '일반', 0, 0, 5200),
    rar('magic', '마법', 1, 1, 2600),
    rar('rare', '희귀', 2, 2, 1300),
    rar('epic', '영웅', 3, 3, 600),
    rar('legendary', '전설', 4, 4, 240),
    rar('unique', '유니크', 5, 4, 60),
  ]);
  function rar(id, labelKo, tier, affixCount, dropWeightBp) {
    return Object.freeze({ id, labelKo, tier, affixCount, dropWeightBp });
  }
  const RARITY_BY_ID = new Map(RARITIES.map((r) => [r.id, r]));

  // ── 부위 7종 (기존 장비 부위 id 체계와 동일) ─────────────────────────
  const SLOTS = Object.freeze([
    'weapon', 'helm', 'armor', 'gloves', 'boots', 'amulet', 'ring',
  ]);
  const SLOT_SET = new Set(SLOTS);

  // ── 스탯 / 캡 (비율 스탯은 bp 정수) ──────────────────────────────────
  // 캡은 기존 합산 기준과 동일: 치명타 75% / 쿨감 40% / 흡혈 25%.
  const STAT_KEYS = Object.freeze([
    'atk', 'def', 'hp', 'mp', 'speed', 'luck',
    'critBp', 'critDmgBp', 'cooldownBp', 'lifestealBp', 'goldFindBp', 'resistBp',
  ]);
  const STAT_CAPS_BP = Object.freeze({
    critBp: 7500, cooldownBp: 4000, lifestealBp: 2500, resistBp: 7500,
  });

  // ── 속성(affix) 풀 12종 ──────────────────────────────────────────────
  // min/max: itemLevel 1 기준 굴림 범위. 레벨당 하한/상한이 각 min의 10%씩
  // (내림, 최소 +0) 성장한다: lo = min + floor((lv-1)*min/10) 등.
  // slots: 해당 속성이 붙을 수 있는 부위. 모든 부위는 풀 4개 이상(전설 보장).
  const AFFIXES = Object.freeze([
    aff('aff_atk', 'atk', 4, 10, ['weapon', 'gloves', 'amulet', 'ring']),
    aff('aff_def', 'def', 3, 8, ['helm', 'armor', 'gloves', 'boots']),
    aff('aff_hp', 'hp', 15, 40, ['helm', 'armor', 'boots', 'amulet', 'ring']),
    aff('aff_mp', 'mp', 10, 30, ['helm', 'amulet', 'ring', 'weapon']),
    aff('aff_speed', 'speed', 1, 3, ['boots', 'gloves', 'weapon', 'ring']),
    aff('aff_luck', 'luck', 2, 6, ['amulet', 'ring', 'gloves', 'helm']),
    aff('aff_crit', 'critBp', 150, 400, ['weapon', 'gloves', 'amulet', 'ring', 'helm']),
    aff('aff_crit_dmg', 'critDmgBp', 400, 1000, ['weapon', 'amulet', 'ring', 'gloves']),
    aff('aff_cooldown', 'cooldownBp', 200, 500, ['helm', 'amulet', 'ring', 'weapon', 'gloves']),
    aff('aff_lifesteal', 'lifestealBp', 100, 300, ['weapon', 'gloves', 'ring', 'amulet']),
    aff('aff_gold_find', 'goldFindBp', 300, 800, ['amulet', 'ring', 'gloves', 'boots', 'helm', 'armor']),
    aff('aff_resist', 'resistBp', 200, 500, ['armor', 'helm', 'boots', 'amulet']),
  ]);
  function aff(id, stat, min, max, slots) {
    return Object.freeze({ id, stat, min, max, slots: Object.freeze(slots.slice()) });
  }
  const AFFIX_BY_ID = new Map(AFFIXES.map((a) => [a.id, a]));
  const affixesForSlot = (slot) => AFFIXES.filter((a) => a.slots.includes(slot));

  // ── 유니크 8종 ───────────────────────────────────────────────────────
  // 각 고정 속성 정확히 4개 + 고유 효과 1개(effect). 수치는 테스트 가설이며
  // 밸런스 기준표 확정 시 조정한다. effect.valueBp는 bp, value는 정수 단위.
  const UNIQUES = Object.freeze([
    uq('uq8_saltfang_blade', '소금 송곳니 검', 'weapon', 20,
      [['atk', 24], ['critBp', 600], ['critDmgBp', 1200], ['lifestealBp', 300]],
      { kind: 'bleed_on_crit', valueBp: 3000, descKo: '치명타 시 30% 출혈' }),
    uq('uq8_tidecaller_staff', '조수 부름 지팡이', 'weapon', 20,
      [['atk', 16], ['mp', 70], ['cooldownBp', 700], ['critBp', 400]],
      { kind: 'mana_on_kill', value: 10, descKo: '처치 시 마나 +10' }),
    uq('uq8_gravekeeper_helm', '묘지기 투구', 'helm', 18,
      [['def', 12], ['hp', 60], ['resistBp', 600], ['luck', 4]],
      { kind: 'undead_damage', valueBp: 2000, descKo: '언데드에게 피해 +20%' }),
    uq('uq8_abyss_plate', '심연 판금갑옷', 'armor', 22,
      [['def', 26], ['hp', 130], ['resistBp', 800], ['speed', 1]],
      { kind: 'thorns', valueBp: 1500, descKo: '받은 피해 15% 반사' }),
    uq('uq8_leech_gloves', '거머리 장갑', 'gloves', 18,
      [['atk', 8], ['lifestealBp', 600], ['speed', 2], ['critBp', 300]],
      { kind: 'heal_on_crit', value: 6, descKo: '치명타 시 체력 +6' }),
    uq('uq8_windwalker_boots', '바람걸음 장화', 'boots', 18,
      [['speed', 6], ['critBp', 400], ['hp', 40], ['goldFindBp', 500]],
      { kind: 'move_speed', valueBp: 1500, descKo: '이동 속도 +15%' }),
    uq('uq8_heart_of_salt', '소금의 심장', 'amulet', 20,
      [['hp', 95], ['mp', 45], ['cooldownBp', 500], ['resistBp', 500]],
      { kind: 'hp_regen', value: 3, descKo: '체력 재생 +3/초' }),
    uq('uq8_blood_ring', '피의 반지', 'ring', 20,
      [['atk', 10], ['lifestealBp', 700], ['critDmgBp', 900], ['hp', 35]],
      { kind: 'low_hp_damage', valueBp: 2500, descKo: '체력 30% 이하에서 피해 +25%' }),
  ]);
  function uq(id, labelKo, slot, levelReq, fixed, effect) {
    return Object.freeze({
      id, labelKo, slot, rarity: 'unique', levelReq,
      affixes: Object.freeze(fixed.map(([stat, value]) => Object.freeze({
        affixId: `fixed_${stat}`, stat, value,
      }))),
      effect: Object.freeze({ ...effect }),
    });
  }
  const UNIQUE_BY_ID = new Map(UNIQUES.map((u) => [u.id, u]));

  const MAX_ITEM_LEVEL = 60;
  const LEDGER_KEYS = Object.freeze(['resources', 'gold', 'silver', 'wood', 'stone', 'iron', 'cost', 'price']);
  const isInt = (v) => typeof v === 'number' && Number.isSafeInteger(v);

  function deepFreeze(v) {
    if (v && typeof v === 'object' && !Object.isFrozen(v)) {
      for (const k of Object.keys(v)) deepFreeze(v[k]);
      Object.freeze(v);
    }
    return v;
  }
  function isPlain(v) {
    try {
      if (!v || typeof v !== 'object' || Array.isArray(v)) return false;
      const p = Object.getPrototypeOf(v);
      if (p !== Object.prototype && p !== null) return false;
      for (const k of Object.keys(v)) {
        if (k === '__proto__' || k === 'constructor' || k === 'prototype') return false;
        const d = Object.getOwnPropertyDescriptor(v, k);
        if (!d || !('value' in d)) return false; // getter 거부
      }
      return true;
    } catch { return false; }
  }
  const exactKeys = (v, keys) => isPlain(v)
    && Object.keys(v).length === keys.length && keys.every((k) => Object.hasOwn(v, k));
  const hasLedgerKey = (v) => isPlain(v) && Object.keys(v).some((k) => LEDGER_KEYS.includes(k));
  const fail = (reason, info) => deepFreeze({ ok: false, reason, item: null, ...(info ? { info } : {}) });
  const succeed = (item, info) => deepFreeze({ ok: true, reason: null, item, ...(info ? { info } : {}) });

  // 결정론 PRNG (mulberry32). seed는 0..2^32-1 정수만 허용.
  function prng(seed) {
    let a = seed >>> 0;
    return function next() {
      a = (a + 0x6D2B79F5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  const affixRange = (a, itemLevel) => ({
    lo: a.min + Math.floor(((itemLevel - 1) * a.min) / 10),
    hi: a.max + Math.floor(((itemLevel - 1) * a.max) / 10),
  });

  // ── 조회 ─────────────────────────────────────────────────────────────
  const listRarities = () => deepFreeze(RARITIES.map((r) => ({ ...r })));
  const getRarity = (id) => {
    const r = RARITY_BY_ID.get(id);
    return r ? deepFreeze({ ...r }) : null;
  };
  const listAffixes = () => deepFreeze(AFFIXES.map((a) => ({ ...a, slots: a.slots.slice() })));
  const listUniques = () => deepFreeze(UNIQUES.map((u) => ({
    ...u, affixes: u.affixes.map((x) => ({ ...x })), effect: { ...u.effect },
  })));
  const getUnique = (id) => {
    const u = UNIQUE_BY_ID.get(id);
    return u ? deepFreeze({
      ...u, affixes: u.affixes.map((x) => ({ ...x })), effect: { ...u.effect },
    }) : null;
  };
  // 희귀도 비교: a가 b보다 높으면 1, 같으면 0, 낮으면 -1, 미지 id면 null.
  function compareRarity(a, b) {
    const ra = RARITY_BY_ID.get(a); const rb = RARITY_BY_ID.get(b);
    if (!ra || !rb) return null;
    return ra.tier === rb.tier ? 0 : ra.tier > rb.tier ? 1 : -1;
  }
  function nextRarity(id) {
    const r = RARITY_BY_ID.get(id);
    if (!r || r.tier >= RARITIES.length - 1) return null;
    return deepFreeze({ ...RARITIES[r.tier + 1] });
  }

  // ── 아이템 생성 ──────────────────────────────────────────────────────
  const ITEM_KEYS = ['schema', 'version', 'rarity', 'slot', 'itemLevel', 'seed', 'uniqueId', 'affixes', 'effect'];
  function makeItem(fields) {
    return deepFreeze({
      schema: MODULE_ID, version: VERSION,
      rarity: fields.rarity, slot: fields.slot, itemLevel: fields.itemLevel,
      seed: fields.seed, uniqueId: fields.uniqueId,
      affixes: fields.affixes.map((x) => ({ ...x })),
      effect: fields.effect ? { ...fields.effect } : null,
    });
  }

  // 일반~전설 굴림. unique는 굴림 대상이 아니다(instantiateUnique 사용).
  function rollItem(input) {
    if (hasLedgerKey(input)) return fail('resource-ledger-forbidden');
    if (!exactKeys(input, ['rarity', 'slot', 'itemLevel', 'seed'])) return fail('invalid-input');
    const rarity = RARITY_BY_ID.get(input.rarity);
    if (!rarity) return fail('unknown-rarity');
    if (rarity.id === 'unique') return fail('unique-not-rollable');
    if (!SLOT_SET.has(input.slot)) return fail('unknown-slot');
    if (!isInt(input.itemLevel) || input.itemLevel < 1 || input.itemLevel > MAX_ITEM_LEVEL) {
      return fail('invalid-item-level');
    }
    if (!isInt(input.seed) || input.seed < 0 || input.seed > 0xFFFFFFFF) return fail('invalid-seed');
    const pool = affixesForSlot(input.slot).slice();
    if (pool.length < rarity.affixCount) return fail('affix-pool-too-small');
    const next = prng(input.seed);
    // 중복 없는 속성 선택: 부분 Fisher-Yates (결정론).
    for (let i = 0; i < rarity.affixCount; i++) {
      const j = i + Math.floor(next() * (pool.length - i));
      [pool[i], pool[j]] = [pool[j], pool[i]];
    }
    const affixes = pool.slice(0, rarity.affixCount).map((a) => {
      const { lo, hi } = affixRange(a, input.itemLevel);
      return { affixId: a.id, stat: a.stat, value: lo + Math.floor(next() * (hi - lo + 1)) };
    });
    return succeed(makeItem({
      rarity: rarity.id, slot: input.slot, itemLevel: input.itemLevel,
      seed: input.seed, uniqueId: null, affixes, effect: null,
    }), { affixCount: affixes.length });
  }

  // 유니크 인스턴스: 고정 속성 4 + 고유 효과. seed 없음(null).
  function instantiateUnique(input) {
    if (hasLedgerKey(input)) return fail('resource-ledger-forbidden');
    if (!exactKeys(input, ['uniqueId'])) return fail('invalid-input');
    const u = UNIQUE_BY_ID.get(input.uniqueId);
    if (!u) return fail('unknown-unique');
    return succeed(makeItem({
      rarity: 'unique', slot: u.slot, itemLevel: u.levelReq,
      seed: null, uniqueId: u.id, affixes: u.affixes, effect: u.effect,
    }), { affixCount: u.affixes.length });
  }

  // ── 아이템 검증 (위조 탐지: 굴림 아이템은 seed로 재굴림해 대조) ──────
  function validateItem(item) {
    try {
      if (!exactKeys(item, ITEM_KEYS)) return false;
      if (item.schema !== MODULE_ID || item.version !== VERSION) return false;
      const rarity = RARITY_BY_ID.get(item.rarity);
      if (!rarity || !SLOT_SET.has(item.slot)) return false;
      if (!isInt(item.itemLevel) || item.itemLevel < 1 || item.itemLevel > MAX_ITEM_LEVEL) return false;
      if (!Array.isArray(item.affixes) || item.affixes.length !== rarity.affixCount) return false;
      for (const x of item.affixes) {
        if (!exactKeys(x, ['affixId', 'stat', 'value'])) return false;
        if (!STAT_KEYS.includes(x.stat) || !isInt(x.value) || x.value <= 0) return false;
      }
      if (new Set(item.affixes.map((x) => x.affixId)).size !== item.affixes.length) return false;
      if (rarity.id === 'unique') {
        const u = UNIQUE_BY_ID.get(item.uniqueId);
        if (!u || item.seed !== null || item.slot !== u.slot || item.itemLevel !== u.levelReq) return false;
        return JSON.stringify(item.affixes) === JSON.stringify(u.affixes)
          && JSON.stringify(item.effect) === JSON.stringify(u.effect);
      }
      if (item.uniqueId !== null || item.effect !== null) return false;
      const rerolled = rollItem({
        rarity: item.rarity, slot: item.slot, itemLevel: item.itemLevel, seed: item.seed,
      });
      return rerolled.ok && JSON.stringify(rerolled.item.affixes) === JSON.stringify(item.affixes);
    } catch { return false; }
  }

  // ── 장착 스탯 합산 ───────────────────────────────────────────────────
  // 부위당 1개, 같은 유니크 중복 무증가(먼저 온 유효 아이템이 부위 차지).
  // 무효 아이템은 rejected로 보고하고 합산에서 제외. 캡 적용 후 반환.
  function computeEquippedStats(items) {
    const raw = {};
    const accepted = [];
    const rejected = [];
    const usedSlots = new Set();
    const usedUniques = new Set();
    const list = Array.isArray(items) ? items : null;
    if (!list) {
      return deepFreeze({
        ok: false, reason: 'invalid-input', stats: {}, rawStats: {},
        accepted: [], rejected: [{ reason: 'invalid_input' }], effects: [],
      });
    }
    const effects = [];
    for (const item of list) {
      if (!validateItem(item)) { rejected.push({ reason: 'invalid_item' }); continue; }
      if (item.uniqueId && usedUniques.has(item.uniqueId)) {
        rejected.push({ reason: 'duplicate_unique', uniqueId: item.uniqueId }); continue;
      }
      if (usedSlots.has(item.slot)) {
        rejected.push({ reason: 'duplicate_slot', slot: item.slot }); continue;
      }
      usedSlots.add(item.slot);
      if (item.uniqueId) usedUniques.add(item.uniqueId);
      accepted.push({ rarity: item.rarity, slot: item.slot, uniqueId: item.uniqueId });
      for (const x of item.affixes) raw[x.stat] = (raw[x.stat] || 0) + x.value;
      if (item.effect) effects.push({ uniqueId: item.uniqueId, ...item.effect });
    }
    const stats = {};
    for (const k of STAT_KEYS) {
      if (!raw[k]) continue;
      const cap = STAT_CAPS_BP[k];
      stats[k] = cap !== undefined ? Math.min(raw[k], cap) : raw[k];
    }
    return deepFreeze({
      ok: true, reason: null, stats, rawStats: { ...raw },
      accepted, rejected, effects,
    });
  }

  // 카탈로그 무결성 자체 점검: 희귀도 6·전설 속성 4·유니크 8·가중치 합·풀 보장.
  function validateCatalog() {
    const errors = [];
    if (RARITIES.length !== 6) errors.push(`rarities!=6:${RARITIES.length}`);
    RARITIES.forEach((r, i) => { if (r.tier !== i) errors.push(`${r.id}:tier!=${i}`); });
    const legendary = RARITY_BY_ID.get('legendary');
    if (!legendary || legendary.affixCount !== 4) errors.push('legendary:affixCount!=4');
    const weightSum = RARITIES.reduce((s, r) => s + r.dropWeightBp, 0);
    if (weightSum !== 10000) errors.push(`dropWeightBp sum!=10000:${weightSum}`);
    for (let i = 1; i < RARITIES.length; i++) {
      if (RARITIES[i].dropWeightBp >= RARITIES[i - 1].dropWeightBp) {
        errors.push(`${RARITIES[i].id}:weight-not-decreasing`);
      }
    }
    for (const slot of SLOTS) {
      if (affixesForSlot(slot).length < 4) errors.push(`${slot}:affix-pool<4`);
    }
    const affixIds = new Set();
    for (const a of AFFIXES) {
      if (affixIds.has(a.id)) errors.push(`dup_affix:${a.id}`);
      affixIds.add(a.id);
      if (!STAT_KEYS.includes(a.stat)) errors.push(`${a.id}:unknown_stat`);
      if (!(a.min > 0 && a.max >= a.min)) errors.push(`${a.id}:bad_range`);
      for (const s of a.slots) if (!SLOT_SET.has(s)) errors.push(`${a.id}:bad_slot:${s}`);
    }
    if (UNIQUES.length !== 8) errors.push(`uniques!=8:${UNIQUES.length}`);
    const uniqueIds = new Set();
    for (const u of UNIQUES) {
      if (uniqueIds.has(u.id)) errors.push(`dup_unique:${u.id}`);
      uniqueIds.add(u.id);
      if (!SLOT_SET.has(u.slot)) errors.push(`${u.id}:bad_slot`);
      if (u.affixes.length !== 4) errors.push(`${u.id}:fixed_affixes!=4`);
      if (new Set(u.affixes.map((x) => x.stat)).size !== 4) errors.push(`${u.id}:dup_stat`);
      for (const x of u.affixes) {
        if (!STAT_KEYS.includes(x.stat) || !isInt(x.value) || x.value <= 0) {
          errors.push(`${u.id}:bad_affix:${x.stat}`);
        }
      }
      if (!u.effect || typeof u.effect.kind !== 'string' || !u.effect.kind) {
        errors.push(`${u.id}:bad_effect`);
      }
    }
    return deepFreeze({
      ok: errors.length === 0, errors,
      rarityCount: RARITIES.length,
      legendaryAffixCount: legendary ? legendary.affixCount : null,
      uniqueCount: UNIQUES.length,
      affixPoolCount: AFFIXES.length,
      dropWeightBpSum: weightSum,
    });
  }

  return Object.freeze({
    MODULE_ID, VERSION, BLOCK_META,
    RARITIES, SLOTS, STAT_KEYS, STAT_CAPS_BP, AFFIXES, UNIQUES, MAX_ITEM_LEVEL,
    listRarities, getRarity, compareRarity, nextRarity,
    listAffixes, listUniques, getUnique,
    rollItem, instantiateUnique, validateItem,
    computeEquippedStats, validateCatalog,
  });
});
