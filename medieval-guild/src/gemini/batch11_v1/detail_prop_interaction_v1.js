/**
 * Dark Salt — Batch 11
 * detail_prop_interaction_v1.js
 *
 * 여관·오두막·던전 디테일 소품 상호작용 & 연출 원장 (순수 ESM · 의존성 0 · import 0)
 * - 맥주잔·밀랍 봉인 편지·빵/치즈 도마·황동 나침반·약초 다발·철제 수갑·해골 성배·벨벳 금관·고대 열쇠
 * - 상호작용 타입: inspect(조사) / pickup(획득) / buff(버프) / clue(단서) / decor(장식)
 * - own data descriptor 검증, 배열 요소 getter/sparse 차단, 중복 tx/소유 상한 검증, 한국어 다크 판타지 툴팁
 */

export const MODULE_VERSION = '1.0.0';
export const MAX_CONSUMED_TX = 2048;
export const MAX_REVISION = 1_000_000_000;

export const INTERACTION_TYPES = Object.freeze([
  'inspect',
  'pickup',
  'buff',
  'clue',
  'decor',
]);

export const PROP_CATALOG = Object.freeze({
  beer_mug: Object.freeze({
    id: 'beer_mug',
    scene: 'inn',
    nameKo: '거품 식은 맥주잔',
    interactionType: 'buff',
    repeatable: false,
    tooltipKo: '쌉싸름한 보리 맥주가 바닥에 절반쯤 남았다. 목을 축이면 잠시 기력이 솟는다.',
    effect: Object.freeze({ buffId: 'inn_warmth', staminaRegenPct: 12, durationSec: 90 }),
  }),
  wax_sealed_letter: Object.freeze({
    id: 'wax_sealed_letter',
    scene: 'inn',
    nameKo: '붉은 밀랍 봉인 편지',
    interactionType: 'clue',
    repeatable: false,
    tooltipKo: '까마귀 문장이 찍힌 밀랍이 반쯤 깨져 있다. 국경 초소의 밀명이 적혀 있을지도 모른다.',
    effect: Object.freeze({ clueId: 'clue_crow_seal', journalEntry: 'crow_letter_01' }),
  }),
  bread_cheese_board: Object.freeze({
    id: 'bread_cheese_board',
    scene: 'inn',
    nameKo: '빵과 치즈 도마',
    interactionType: 'buff',
    repeatable: false,
    tooltipKo: '투박하게 썬 호밀빵과 훈제 치즈. 모험 전 허기를 채우기에 충분하다.',
    effect: Object.freeze({ buffId: 'hearth_meal', hpRegenPct: 8, durationSec: 120 }),
  }),
  brass_compass: Object.freeze({
    id: 'brass_compass',
    scene: 'cabin',
    nameKo: '황동 나침반',
    interactionType: 'pickup',
    repeatable: false,
    tooltipKo: '유리에 잔금이 갔지만 바늘은 여전히 북쪽을 정확히 가리킨다.',
    effect: Object.freeze({ itemId: 'item_brass_compass', qty: 1 }),
  }),
  herb_bundle: Object.freeze({
    id: 'herb_bundle',
    scene: 'cabin',
    nameKo: '말린 약초 다발',
    interactionType: 'pickup',
    repeatable: false,
    tooltipKo: '들보에 매달아 말린 쓴쑥과 이끼. 붕대와 물약의 재료로 쓰인다.',
    effect: Object.freeze({ itemId: 'item_herb_bundle', qty: 2 }),
  }),
  iron_shackles: Object.freeze({
    id: 'iron_shackles',
    scene: 'dungeon',
    nameKo: '녹슨 철제 수갑',
    interactionType: 'inspect',
    repeatable: true,
    tooltipKo: '차가운 쇠고랑에 마른 핏자국이 엉겨 붙어 있다. 오래된 포로의 흔적이다.',
    effect: Object.freeze({ loreId: 'lore_prisoner_shackles' }),
  }),
  skull_chalice: Object.freeze({
    id: 'skull_chalice',
    scene: 'dungeon',
    nameKo: '해골 성배',
    interactionType: 'clue',
    repeatable: false,
    tooltipKo: '안쪽에 마법진 찌꺼기가 굳어 있다. 이곳에서 금지된 의식이 치러졌다.',
    effect: Object.freeze({ clueId: 'clue_blood_rite', journalEntry: 'chalice_rite_01' }),
  }),
  velvet_crown: Object.freeze({
    id: 'velvet_crown',
    scene: 'dungeon',
    nameKo: '벨벳 받침 금관',
    interactionType: 'pickup',
    repeatable: false,
    tooltipKo: '먼지를 뒤집어쓴 작은 왕관. 가문은 몰락했어도 금의 무게는 변하지 않았다.',
    effect: Object.freeze({ itemId: 'item_velvet_crown', qty: 1 }),
  }),
  ancient_key: Object.freeze({
    id: 'ancient_key',
    scene: 'dungeon',
    nameKo: '고대 철제 열쇠',
    interactionType: 'pickup',
    repeatable: false,
    tooltipKo: '이빨이 세 갈래로 닳은 무거운 열쇠. 지하 회랑의 봉인된 문과 맞물릴 듯하다.',
    effect: Object.freeze({ itemId: 'item_ancient_key', qty: 1 }),
  }),
  tallow_candle: Object.freeze({
    id: 'tallow_candle',
    scene: 'inn',
    nameKo: '촛농 흐른 밀랍초',
    interactionType: 'decor',
    repeatable: true,
    tooltipKo: '바람이 스칠 때마다 그을린 심지가 위태롭게 흔들린다.',
    effect: null,
  }),
});

const FAIL = (error, detail = null) => Object.freeze({
  ok: false,
  error,
  detail,
  applied: false,
  verified: false,
  requiresHostCas: true,
});

function safeIsPlainObject(value) {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return false;
  try {
    const proto = Object.getPrototypeOf(value);
    return proto === Object.prototype || proto === null;
  } catch {
    return false;
  }
}

function safeReadOwnData(obj, key) {
  if (obj === null || typeof obj !== 'object') return { ok: false, error: 'INVALID_OBJECT' };
  try {
    const desc = Object.getOwnPropertyDescriptor(obj, key);
    if (!desc) return { ok: true, exists: false, value: undefined };
    if ('get' in desc || 'set' in desc) return { ok: false, error: 'ACCESSOR_PROPERTY_FORBIDDEN' };
    return { ok: true, exists: true, value: desc.value };
  } catch {
    return { ok: false, error: 'PROXY_OR_TRAP_ERROR' };
  }
}

function isStrictString(v, maxLen = 128) {
  return typeof v === 'string' && v.length > 0 && v.length <= maxLen && v.trim() === v;
}

function isStrictNonNegInt(v, max = MAX_REVISION) {
  return typeof v === 'number' && Number.isSafeInteger(v) && v >= 0 && v <= max;
}

function snapshotStringArray(arr, maxLen = MAX_CONSUMED_TX) {
  try {
    if (!Array.isArray(arr)) return { ok: false, error: 'INVALID_ARRAY' };
    if (Object.getOwnPropertyDescriptor(arr, Symbol.iterator)) return { ok: false, error: 'CUSTOM_ITERATOR_FORBIDDEN' };
    const lenDesc = Object.getOwnPropertyDescriptor(arr, 'length');
    if (!lenDesc || 'get' in lenDesc || 'set' in lenDesc) return { ok: false, error: 'ACCESSOR_PROPERTY_FORBIDDEN' };
    const len = lenDesc.value;
    if (!isStrictNonNegInt(len, maxLen)) return { ok: false, error: 'ARRAY_LENGTH_INVALID' };
    const out = [];
    const seen = new Set();
    for (let i = 0; i < len; i++) {
      const desc = Object.getOwnPropertyDescriptor(arr, String(i));
      if (!desc) return { ok: false, error: 'SPARSE_ARRAY_FORBIDDEN' };
      if ('get' in desc || 'set' in desc) return { ok: false, error: 'ACCESSOR_PROPERTY_FORBIDDEN' };
      if (!isStrictString(desc.value)) return { ok: false, error: 'INVALID_ARRAY_ELEMENT' };
      if (seen.has(desc.value)) return { ok: false, error: 'DUPLICATE_ARRAY_ELEMENT' };
      seen.add(desc.value);
      out.push(desc.value);
    }
    return { ok: true, value: out };
  } catch {
    return { ok: false, error: 'PROXY_OR_TRAP_ERROR' };
  }
}

function freezeState(s) {
  return Object.freeze({
    version: MODULE_VERSION,
    sceneId: s.sceneId,
    revision: s.revision,
    consumedPropIds: Object.freeze([...s.consumedPropIds]),
    discoveredClueIds: Object.freeze([...s.discoveredClueIds]),
    consumedTxIds: Object.freeze([...s.consumedTxIds]),
  });
}

function validateState(raw) {
  if (!safeIsPlainObject(raw)) return { ok: false, error: 'INVALID_STATE' };
  const keys = ['version', 'sceneId', 'revision', 'consumedPropIds', 'discoveredClueIds', 'consumedTxIds'];
  const s = {};
  for (const k of keys) {
    const r = safeReadOwnData(raw, k);
    if (!r.ok) return r;
    if (!r.exists) return { ok: false, error: `MISSING_FIELD_${k}` };
    s[k] = r.value;
  }
  if (s.version !== MODULE_VERSION) return { ok: false, error: 'INVALID_VERSION' };
  if (!isStrictString(s.sceneId)) return { ok: false, error: 'INVALID_SCENE_ID' };
  if (!isStrictNonNegInt(s.revision, MAX_REVISION)) return { ok: false, error: 'INVALID_REVISION' };
  const cProps = snapshotStringArray(s.consumedPropIds, 256);
  if (!cProps.ok) return cProps;
  const cClues = snapshotStringArray(s.discoveredClueIds, 256);
  if (!cClues.ok) return cClues;
  const cTx = snapshotStringArray(s.consumedTxIds, MAX_CONSUMED_TX);
  if (!cTx.ok) return cTx;
  s.consumedPropIds = cProps.value;
  s.discoveredClueIds = cClues.value;
  s.consumedTxIds = cTx.value;
  return { ok: true, state: s };
}

export function createPropLedgerState(sceneId) {
  if (!isStrictString(sceneId)) return FAIL('INVALID_SCENE_ID');
  return Object.freeze({
    ok: true,
    state: freezeState({
      sceneId,
      revision: 0,
      consumedPropIds: [],
      discoveredClueIds: [],
      consumedTxIds: [],
    }),
    applied: false,
    verified: false,
    requiresHostCas: true,
  });
}

export function getPropTooltip(propId) {
  if (!isStrictString(propId)) return FAIL('INVALID_PROP_ID');
  if (!Object.prototype.hasOwnProperty.call(PROP_CATALOG, propId)) return FAIL('UNKNOWN_PROP_ID', propId);
  const p = PROP_CATALOG[propId];
  return Object.freeze({
    ok: true,
    propId: p.id,
    nameKo: p.nameKo,
    scene: p.scene,
    interactionType: p.interactionType,
    repeatable: p.repeatable,
    tooltipKo: p.tooltipKo,
  });
}

export function interactWithProp(rawState, rawInput) {
  const vs = validateState(rawState);
  if (!vs.ok) return FAIL(vs.error);
  if (!safeIsPlainObject(rawInput)) return FAIL('INVALID_INPUT');

  const propRead = safeReadOwnData(rawInput, 'propId');
  const txRead = safeReadOwnData(rawInput, 'txId');
  const aliveRead = safeReadOwnData(rawInput, 'actorAlive');
  const distRead = safeReadOwnData(rawInput, 'distanceM');
  if (!propRead.ok) return FAIL(propRead.error);
  if (!txRead.ok) return FAIL(txRead.error);
  if (!aliveRead.ok) return FAIL(aliveRead.error);
  if (!distRead.ok) return FAIL(distRead.error);

  if (!propRead.exists || !isStrictString(propRead.value)) return FAIL('INVALID_PROP_ID');
  if (!txRead.exists || !isStrictString(txRead.value)) return FAIL('INVALID_TX_ID');
  const actorAlive = aliveRead.exists ? aliveRead.value : true;
  if (typeof actorAlive !== 'boolean') return FAIL('INVALID_ACTOR_ALIVE');
  if (!actorAlive) return FAIL('ACTOR_DEAD');

  const distanceM = distRead.exists ? distRead.value : 0;
  if (typeof distanceM !== 'number' || !Number.isFinite(distanceM) || distanceM < 0) return FAIL('INVALID_DISTANCE');
  if (distanceM > 3.5) return FAIL('OUT_OF_INTERACT_RANGE', distanceM);

  const propId = propRead.value;
  const txId = txRead.value;
  if (!Object.prototype.hasOwnProperty.call(PROP_CATALOG, propId)) return FAIL('UNKNOWN_PROP_ID', propId);
  const prop = PROP_CATALOG[propId];

  const s = vs.state;
  if (s.consumedTxIds.includes(txId)) return FAIL('DUPLICATE_TX_ID');
  if (s.consumedTxIds.length >= MAX_CONSUMED_TX) return FAIL('TX_LEDGER_FULL');
  if (s.revision >= MAX_REVISION) return FAIL('REVISION_EXHAUSTED');

  if (!prop.repeatable && s.consumedPropIds.includes(propId)) {
    return FAIL('PROP_ALREADY_CONSUMED', propId);
  }

  const nextProps = [...s.consumedPropIds];
  const nextClues = [...s.discoveredClueIds];
  if (!prop.repeatable) nextProps.push(propId);
  if (prop.interactionType === 'clue' && prop.effect && prop.effect.clueId && !nextClues.includes(prop.effect.clueId)) {
    nextClues.push(prop.effect.clueId);
  }

  const nextState = freezeState({
    sceneId: s.sceneId,
    revision: s.revision + 1,
    consumedPropIds: nextProps,
    discoveredClueIds: nextClues,
    consumedTxIds: [...s.consumedTxIds, txId],
  });

  return Object.freeze({
    ok: true,
    state: nextState,
    propId: prop.id,
    nameKo: prop.nameKo,
    interactionType: prop.interactionType,
    tooltipKo: prop.tooltipKo,
    candidateEffect: prop.effect ? Object.freeze({ ...prop.effect }) : null,
    applied: false,
    verified: false,
    requiresHostCas: true,
  });
}
