/**
 * Dark Salt — Batch 11
 * detail_prop_interaction_v1.js
 *
 * 여관·오두막·던전 디테일 소품 상호작용 & 연출 원장 (순수 ESM · 의존성 0 · import 0)
 * - 맥주잔·밀랍 봉인 편지·빵/치즈 도마·황동 나침반·약초 다발·철제 수갑·해골 성배·벨벳 금관·고대 열쇠
 * - 상호작용 타입: inspect(조사) / pickup(획득) / buff(버프) / clue(단서) / decor(장식)
 * - own data descriptor 검증, 배열 요소 getter/sparse 차단, 중복 tx/소유 상한 검증, 한국어 다크 판타지 툴팁
 * - v1.1.0 (닷 반례): revoked Proxy 전경계 fail-closed, actorAlive/distanceM 기본값 금지(필수 host 증거),
 *   서로 다른 tx의 같은 revision 중복 후보는 applied=false 유지 + hostContext(account/sceneInstance/owner/
 *   revision/receipt) 결속 CAS 후보 계약(자칭 증거 unverified), consumedPropIds/discoveredClueIds 256
 *   상한 사전검사(PR-01), state.sceneId ↔ prop.scene 교차검증(PR-02)
 */

export const MODULE_VERSION = '1.1.0';
export const MAX_CONSUMED_TX = 2048;
export const MAX_CONSUMED_PROPS = 256;
export const MAX_DISCOVERED_CLUES = 256;
export const MAX_REVISION = 1_000_000_000;
export const MAX_INTERACT_DISTANCE_M = 3.5;
export const SCENE_IDS = Object.freeze(['inn', 'cabin', 'dungeon']);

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
  evidenceVerified: false,
  hostContextVerified: false,
  evidenceTrust: 'unverified_self_claimed',
  requiresHostCas: true,
});

function safeIsPlainObject(value) {
  // Array.isArray/getPrototypeOf는 revoked Proxy에서 throw하므로 전 구간 try 안에서 판정한다.
  try {
    if (value === null || typeof value !== 'object' || Array.isArray(value)) return false;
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

// sceneId는 '<scene>' 또는 '<scene>_<instance>' / '<scene>-<instance>' / '<scene>:<instance>'만 허용.
// 'innocent_01'처럼 접두사만 겹치는 장면 사칭을 차단한다.
function sceneOfSceneId(sceneId) {
  if (!isStrictString(sceneId)) return null;
  for (const scene of SCENE_IDS) {
    if (sceneId === scene) return scene;
    if (
      sceneId.length > scene.length + 1
      && sceneId.startsWith(scene)
      && (sceneId[scene.length] === '_' || sceneId[scene.length] === '-' || sceneId[scene.length] === ':')
    ) return scene;
  }
  return null;
}

// 정확히 keys만 가진 plain object를 own data descriptor로 스냅샷한다.
// 미지 필드는 값을 읽지 않고 거부(getter/revoked 값 미접촉), 누락은 values에 undefined로 남겨
// 호출자가 필드별 오류명을 정한다. Proxy trap/revoked는 throw 없이 fail-closed.
function readExactPlainObject(raw, keys, invalidError) {
  if (!safeIsPlainObject(raw)) return { ok: false, error: invalidError };
  let ownKeys;
  try {
    ownKeys = Reflect.ownKeys(raw);
  } catch {
    return { ok: false, error: 'PROXY_OR_TRAP_ERROR' };
  }
  for (const k of ownKeys) {
    if (typeof k !== 'string' || !keys.includes(k)) {
      return { ok: false, error: 'UNKNOWN_FIELD', detail: typeof k === 'string' ? k : null };
    }
  }
  const values = {};
  for (const k of keys) {
    const r = safeReadOwnData(raw, k);
    if (!r.ok) return r;
    values[k] = r.exists ? r.value : undefined;
    values[`__exists_${k}`] = r.exists;
  }
  return { ok: true, values };
}

function snapshotStringArray(arr, maxLen = MAX_CONSUMED_TX) {
  try {
    if (!Array.isArray(arr)) return { ok: false, error: 'INVALID_ARRAY' };
    if (Object.getPrototypeOf(arr) !== Array.prototype) return { ok: false, error: 'INVALID_ARRAY' };
    if (Object.getOwnPropertyDescriptor(arr, Symbol.iterator)) return { ok: false, error: 'CUSTOM_ITERATOR_FORBIDDEN' };
    const lenDesc = Object.getOwnPropertyDescriptor(arr, 'length');
    if (!lenDesc || 'get' in lenDesc || 'set' in lenDesc) return { ok: false, error: 'ACCESSOR_PROPERTY_FORBIDDEN' };
    const len = lenDesc.value;
    if (!isStrictNonNegInt(len, maxLen)) return { ok: false, error: 'ARRAY_LENGTH_INVALID' };
    // length+인덱스 외 own 필드(값이 revoked Proxy여도 읽지 않음)는 거부한다.
    for (const k of Reflect.ownKeys(arr)) {
      if (k === 'length') continue;
      if (typeof k !== 'string' || !/^(0|[1-9]\d*)$/.test(k) || Number(k) >= len) {
        return { ok: false, error: 'UNKNOWN_FIELD' };
      }
    }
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

const STATE_KEYS = ['version', 'sceneId', 'revision', 'consumedPropIds', 'discoveredClueIds', 'consumedTxIds'];
const INPUT_KEYS = ['propId', 'txId', 'actorAlive', 'distanceM', 'hostContext'];
const HOST_CONTEXT_KEYS = ['accountId', 'sceneInstanceId', 'ownerId', 'revision', 'receiptId'];

function validateState(raw) {
  const read = readExactPlainObject(raw, STATE_KEYS, 'INVALID_STATE');
  if (!read.ok) return read;
  const s = {};
  for (const k of STATE_KEYS) {
    if (!read.values[`__exists_${k}`]) return { ok: false, error: `MISSING_FIELD_${k}` };
    s[k] = read.values[k];
  }
  if (s.version !== MODULE_VERSION) return { ok: false, error: 'INVALID_VERSION' };
  if (!sceneOfSceneId(s.sceneId)) return { ok: false, error: 'INVALID_SCENE_ID' };
  if (!isStrictNonNegInt(s.revision, MAX_REVISION)) return { ok: false, error: 'INVALID_REVISION' };
  const cProps = snapshotStringArray(s.consumedPropIds, MAX_CONSUMED_PROPS);
  if (!cProps.ok) return cProps;
  const cClues = snapshotStringArray(s.discoveredClueIds, MAX_DISCOVERED_CLUES);
  if (!cClues.ok) return cClues;
  const cTx = snapshotStringArray(s.consumedTxIds, MAX_CONSUMED_TX);
  if (!cTx.ok) return cTx;
  s.consumedPropIds = cProps.value;
  s.discoveredClueIds = cClues.value;
  s.consumedTxIds = cTx.value;
  return { ok: true, state: s };
}

// hostContext는 호출자 자칭 증거다. 형식·결속(revision/sceneInstance)만 검사하고
// 진위(account/owner/receipt 소유)는 host CAS가 검증해야 하므로 verified로 승격하지 않는다.
function validateHostContext(raw, state) {
  const read = readExactPlainObject(raw, HOST_CONTEXT_KEYS, 'INVALID_HOST_CONTEXT');
  if (!read.ok) return read;
  const ctx = {};
  for (const k of HOST_CONTEXT_KEYS) {
    if (!read.values[`__exists_${k}`]) return { ok: false, error: `MISSING_HOST_CONTEXT_FIELD_${k}` };
    ctx[k] = read.values[k];
  }
  if (!isStrictString(ctx.accountId)) return { ok: false, error: 'INVALID_HOST_CONTEXT_ACCOUNT_ID' };
  if (!isStrictString(ctx.sceneInstanceId)) return { ok: false, error: 'INVALID_HOST_CONTEXT_SCENE_INSTANCE_ID' };
  if (!isStrictString(ctx.ownerId)) return { ok: false, error: 'INVALID_HOST_CONTEXT_OWNER_ID' };
  if (!isStrictString(ctx.receiptId)) return { ok: false, error: 'INVALID_HOST_CONTEXT_RECEIPT_ID' };
  if (!isStrictNonNegInt(ctx.revision, MAX_REVISION)) return { ok: false, error: 'INVALID_HOST_CONTEXT_REVISION' };
  if (ctx.sceneInstanceId !== state.sceneId) return { ok: false, error: 'HOST_CONTEXT_SCENE_MISMATCH' };
  if (ctx.revision !== state.revision) return { ok: false, error: 'HOST_CONTEXT_REVISION_MISMATCH' };
  return { ok: true, context: ctx };
}

export function createPropLedgerState(sceneId) {
  try {
    if (!sceneOfSceneId(sceneId)) return FAIL('INVALID_SCENE_ID');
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
      evidenceVerified: false,
      hostContextVerified: false,
      evidenceTrust: 'unverified_self_claimed',
      requiresHostCas: true,
    });
  } catch {
    return FAIL('PROXY_OR_TRAP_ERROR');
  }
}

export function getPropTooltip(propId) {
  try {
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
      applied: false,
      verified: false,
      requiresHostCas: true,
    });
  } catch {
    return FAIL('PROXY_OR_TRAP_ERROR');
  }
}

export function interactWithProp(rawState, rawInput) {
  try {
    return interactWithPropInner(rawState, rawInput);
  } catch {
    // revoked Proxy 등 어떤 경계에서도 예외가 새지 않게 fail-closed.
    return FAIL('PROXY_OR_TRAP_ERROR');
  }
}

function interactWithPropInner(rawState, rawInput) {
  const vs = validateState(rawState);
  if (!vs.ok) return FAIL(vs.error, vs.detail ?? null);
  const s = vs.state;

  const read = readExactPlainObject(rawInput, INPUT_KEYS, 'INVALID_INPUT');
  if (!read.ok) return FAIL(read.error, read.detail ?? null);
  const v = read.values;

  if (!v.__exists_propId || !isStrictString(v.propId)) return FAIL('INVALID_PROP_ID');
  if (!v.__exists_txId || !isStrictString(v.txId)) return FAIL('INVALID_TX_ID');
  // actorAlive/distanceM은 필수 host 증거 — 생략 시 기본값(true/0)으로 채우지 않는다.
  if (!v.__exists_actorAlive) return FAIL('MISSING_HOST_EVIDENCE_actorAlive');
  if (!v.__exists_distanceM) return FAIL('MISSING_HOST_EVIDENCE_distanceM');
  if (!v.__exists_hostContext) return FAIL('MISSING_HOST_CONTEXT');

  const actorAlive = v.actorAlive;
  if (typeof actorAlive !== 'boolean') return FAIL('INVALID_ACTOR_ALIVE');
  if (!actorAlive) return FAIL('ACTOR_DEAD');

  const distanceM = v.distanceM;
  if (typeof distanceM !== 'number' || !Number.isFinite(distanceM) || distanceM < 0) return FAIL('INVALID_DISTANCE');
  if (distanceM > MAX_INTERACT_DISTANCE_M) return FAIL('OUT_OF_INTERACT_RANGE', distanceM);

  const propId = v.propId;
  const txId = v.txId;
  if (!Object.prototype.hasOwnProperty.call(PROP_CATALOG, propId)) return FAIL('UNKNOWN_PROP_ID', propId);
  const prop = PROP_CATALOG[propId];

  // PR-02: 원장 장면과 소품 배치 장면 교차검증.
  if (sceneOfSceneId(s.sceneId) !== prop.scene) return FAIL('SCENE_MISMATCH', propId);

  const hc = validateHostContext(v.hostContext, s);
  if (!hc.ok) return FAIL(hc.error, hc.detail ?? null);
  const ctx = hc.context;

  if (s.consumedTxIds.includes(txId)) return FAIL('DUPLICATE_TX_ID');
  if (s.consumedTxIds.length >= MAX_CONSUMED_TX) return FAIL('TX_LEDGER_FULL');
  if (s.revision >= MAX_REVISION) return FAIL('REVISION_EXHAUSTED');

  if (!prop.repeatable && s.consumedPropIds.includes(propId)) {
    return FAIL('PROP_ALREADY_CONSUMED', propId);
  }

  const clueId = prop.interactionType === 'clue' && prop.effect ? prop.effect.clueId : null;
  const needsPropPush = !prop.repeatable;
  const needsCluePush = Boolean(clueId) && !s.discoveredClueIds.includes(clueId);
  // PR-01: push 전에 256 상한을 사전검사해 257개 state 후보를 만들지 않는다(원자적 거부).
  if (needsPropPush && s.consumedPropIds.length >= MAX_CONSUMED_PROPS) {
    return FAIL('CONSUMED_PROP_LEDGER_FULL');
  }
  if (needsCluePush && s.discoveredClueIds.length >= MAX_DISCOVERED_CLUES) {
    return FAIL('DISCOVERED_CLUE_LEDGER_FULL');
  }

  const nextProps = needsPropPush ? [...s.consumedPropIds, propId] : [...s.consumedPropIds];
  const nextClues = needsCluePush ? [...s.discoveredClueIds, clueId] : [...s.discoveredClueIds];
  const nextState = freezeState({
    sceneId: s.sceneId,
    revision: s.revision + 1,
    consumedPropIds: nextProps,
    discoveredClueIds: nextClues,
    consumedTxIds: [...s.consumedTxIds, txId],
  });

  // CAS 후보 계약: 순수 함수는 같은 revision에서 서로 다른 tx 후보를 여럿 만들 수 있으므로
  // applied=false를 유지하고, host가 account/sceneInstance/owner/revision/receipt를 원자적으로
  // 대조·소비해 정확히 하나만 수락해야 한다. actorAlive/distanceM/hostContext는 자칭 증거라
  // host 검증 전까지 unverified다.
  const casCandidate = Object.freeze({
    kind: 'detail_prop_interaction',
    accountId: ctx.accountId,
    sceneInstanceId: ctx.sceneInstanceId,
    ownerId: ctx.ownerId,
    receiptId: ctx.receiptId,
    sceneId: s.sceneId,
    propScene: prop.scene,
    propId: prop.id,
    txId,
    expectedRevision: s.revision,
    nextRevision: s.revision + 1,
    actorAlive,
    distanceM: distanceM === 0 ? 0 : distanceM,
    applied: false,
    verified: false,
    evidenceVerified: false,
    hostContextVerified: false,
    evidenceTrust: 'unverified_self_claimed',
    requiresHostCas: true,
    hostCasRequirements: Object.freeze([
      'verify_account_owner_scene_instance',
      'expected_revision_must_match_current',
      'receipt_must_be_unused_and_consumed_once',
      'tx_must_be_unused_and_consumed_once',
      'verify_actor_alive_and_distance',
      'reject_stale_revision_candidates',
    ]),
  });

  return Object.freeze({
    ok: true,
    state: nextState,
    propId: prop.id,
    nameKo: prop.nameKo,
    interactionType: prop.interactionType,
    tooltipKo: prop.tooltipKo,
    candidateEffect: prop.effect ? Object.freeze({ ...prop.effect }) : null,
    casCandidate,
    expectedRevision: s.revision,
    nextRevision: s.revision + 1,
    applied: false,
    verified: false,
    evidenceVerified: false,
    hostContextVerified: false,
    evidenceTrust: 'unverified_self_claimed',
    requiresHostCas: true,
  });
}
