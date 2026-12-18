// npc_services_lore.js — S 블록: 마을 NPC 서비스 + 《다크 솔트》 상호작용 대사
//
// 순수 함수 모듈. DOM 접근 없음, 전역 난수 없음, API 키/BYOK 불필요.
// 모든 서비스는 (state, request) -> 결과 객체를 반환하며 입력 state를 변경하지 않는다.
// 성공 시 은화 차감·서비스 결과·requestId 처리 원장이 하나의 새 state에 함께 담겨
// 한 번에 저장할 수 있다(원자 반환). 실패/재전송/충돌 시 차감은 0이다.
//
// 경계 (닷 검수 기준):
//  1. 감정(appraisal)은 기존 #95 relic_appraisal 모듈의 몫이다. 이 모듈은 감정 가격을
//     새로 정하지 않고 은화를 차감하지 않으며, 미확인 전설/세트 여부와 외부 감정
//     모듈로 넘길 descriptor/route만 반환한다.
//  2. 수리 실패(불필요/가득/대상 없음/잔액 부족), 포션 가득 참, 같은 requestId
//     재요청에는 차감이 없다. 성공 재전송은 같은 결과를 replay하고, 같은 requestId에
//     다른 payload가 오면 충돌로 거부한다. 원장은 JSON 저장·재로드 후에도 유지된다.
//  3. 대사는 키 없이 결정론적으로 선택된다(시드/순환 인덱스/주입 RNG). 무효 RNG는
//     명시된 fallback 대사로 일관되게 처리하며 은화/보상 대체 지급은 없다.
//
// 가격 주의: 아래 수리/축복/포션 가격은 테스트 가설(test hypothesis)이다.
// 실제 밸런스 확정값이 아니다. 감정 가격은 이 모듈에 두지 않는다.

export const NPC_SERVICES_VERSION = 1;

// 테스트 가설 가격. 감정 가격은 의도적으로 없음(null이 아니라 키 자체가 없음).
export const SERVICE_PRICES_TEST_HYPOTHESIS = Object.freeze({
  repairBaseSilver: '5',
  repairPerMissingDurabilitySilver: '2',
  potionEachSilver: '15',
  blessingSilver: Object.freeze({
    salt_ward: '40',
    ember_oath: '40',
    grave_lantern: '25',
  }),
  note: 'TEST_HYPOTHESIS_ONLY_NOT_FINAL_BALANCE',
});

export const APPRAISAL_ROUTE = Object.freeze({
  route: 'relic_appraisal',
  module: 'relic_appraisal',
  issueRef: '#95',
});

export const BLESSINGS = Object.freeze({
  salt_ward: Object.freeze({
    id: 'salt_ward', name: '소금 결계', durationTicks: 100,
    effect: Object.freeze({ kind: 'defense_up', magnitude: 10 }),
  }),
  ember_oath: Object.freeze({
    id: 'ember_oath', name: '잿불 맹세', durationTicks: 100,
    effect: Object.freeze({ kind: 'attack_up', magnitude: 10 }),
  }),
  grave_lantern: Object.freeze({
    id: 'grave_lantern', name: '묘지 등불', durationTicks: 160,
    effect: Object.freeze({ kind: 'reveal_hidden', magnitude: 1 }),
  }),
});

export const NPCS = Object.freeze([
  Object.freeze({
    id: 'blacksmith', name: '대장장이 브람', role: 'blacksmith',
    services: Object.freeze(['repair']),
    place: '소금에 절은 대장간',
  }),
  Object.freeze({
    id: 'appraiser', name: '감정사 세라핀', role: 'appraiser',
    services: Object.freeze(['appraisal_route']),
    place: '봉인된 유물 상점',
  }),
  Object.freeze({
    id: 'priest', name: '사제 오도', role: 'priest',
    services: Object.freeze(['blessing', 'potion_refill']),
    place: '검은 소금 성당',
  }),
]);

const D = (id, npcId, context, text) => Object.freeze({ id, npcId, context, text });

// 《다크 솔트》 세계관 대사 36종 (NPC 3인 × 맥락 6종 × 2종).
export const DIALOGUES = Object.freeze([
  // 대장장이 브람
  D('bs_greet_1', 'blacksmith', 'greeting', '검은 소금이 쇠를 갉는 마을에 오신 걸 환영하오. 칼날이 무뎌졌으면 이리 내놓으시오.'),
  D('bs_greet_2', 'blacksmith', 'greeting', '화로의 재가 식기 전에 왔군. 심연은 기다려주지 않으니, 장비부터 보자고.'),
  D('bs_service_1', 'blacksmith', 'service', '금이 간 갑옷은 소금물에 담그면 비명을 지르지. 그 비명이 멎을 때가 수리가 끝난 때요.'),
  D('bs_service_2', 'blacksmith', 'service', '내구도가 닳은 만큼만 받겠소. 멀쩡한 쇠에 은화를 얹는 건 도둑질이나 다름없으니.'),
  D('bs_success_1', 'blacksmith', 'success', '됐다. 이제 이 날은 소금 껍질도, 그 아래 숨은 것들도 벨 수 있을 거요.'),
  D('bs_success_2', 'blacksmith', 'success', '수리 끝. 다음엔 부러지기 전에 오시오. 부러진 검은 주인보다 먼저 죽는 법이니.'),
  D('bs_failure_1', 'blacksmith', 'failure', '이건 고칠 게 없소. 은화는 주머니에 넣어두시오, 심연에선 그게 목숨값이니.'),
  D('bs_failure_2', 'blacksmith', 'failure', '은화가 모자라면 외상은 없소. 소금이 외상을 갚은 자를 본 적 있소? 나도 없소.'),
  D('bs_lore_1', 'blacksmith', 'lore', '옛 왕은 바다를 소금으로 봉인했지. 바다는 죽지 않았소. 그저 하얗게 굳어 우리를 기다릴 뿐.'),
  D('bs_lore_2', 'blacksmith', 'lore', '이 마을 쇠는 전부 소금광에서 캐오. 그래서 밤이면 대장간 벽에서 파도 소리가 나지.'),
  D('bs_farewell_1', 'blacksmith', 'farewell', '조심히 가시오. 소금 안개가 짙은 밤엔, 자기 그림자도 믿지 마시오.'),
  D('bs_farewell_2', 'blacksmith', 'farewell', '칼을 갈았으면 돌아올 길도 갈아두시오. 그게 이 마을의 인사법이오.'),
  // 감정사 세라핀
  D('ap_greet_1', 'appraiser', 'greeting', '미확인 유물을 들고 오셨군요. 봉인이 살아 있는 물건은, 먼저 제 눈을 거쳐야 해요.'),
  D('ap_greet_2', 'appraiser', 'greeting', '어서 오세요. 다만 경고하죠 — 이름을 모르는 전설은 주인을 고르는 법이에요.'),
  D('ap_service_1', 'appraiser', 'service', '감정 자체는 봉인실의 의식으로 넘겨드려요. 저는 길잡이일 뿐, 값은 그쪽 원장이 정하죠.'),
  D('ap_service_2', 'appraiser', 'service', '전설이거나 세트의 조각이고, 아직 정체를 숨기고 있을 때만 감정으로 연결해 드려요.'),
  D('ap_success_1', 'appraiser', 'success', '연결했어요. 봉인실 문이 열리면, 그 물건의 진짜 이름이 당신을 부를 거예요.'),
  D('ap_success_2', 'appraiser', 'success', '넘겼습니다. 감정이 끝나기 전엔 착용하지 마세요. 소금은 성급한 손을 좋아해요.'),
  D('ap_failure_1', 'appraiser', 'failure', '이미 이름이 밝혀진 물건이에요. 두 번 감정한다고 전설이 더 깊어지진 않아요.'),
  D('ap_failure_2', 'appraiser', 'failure', '이건 감정 대상이 아니에요. 평범한 물건에 전설의 값을 매기진 않죠.'),
  D('ap_lore_1', 'appraiser', 'lore', '다크 솔트는 죽은 신의 눈물이 굳은 거라죠. 그래서 유물마다 울음소리가 배어 있어요.'),
  D('ap_lore_2', 'appraiser', 'lore', '세트 유물은 흩어진 형제예요. 하나를 감정하면, 나머지가 꿈에서 당신을 찾아와요.'),
  D('ap_farewell_1', 'appraiser', 'farewell', '가세요. 그리고 밤에 유물이 속삭이면, 대답하지 말고 아침까지 기다리세요.'),
  D('ap_farewell_2', 'appraiser', 'farewell', '다음 미확인 유물을 찾으면 또 오세요. 봉인은 혼자 뜯는 게 아니에요.'),
  // 사제 오도
  D('pr_greet_1', 'priest', 'greeting', '검은 소금 성당에 오신 것을 환영합니다. 상처 입은 자에게, 이 문은 늘 열려 있어요.'),
  D('pr_greet_2', 'priest', 'greeting', '촛불이 꺼지지 않았군요. 아직 당신 차례가 아니라는 뜻입니다. 앉으세요.'),
  D('pr_service_1', 'priest', 'service', '축복은 겹쳐 쌓이지 않습니다. 같은 축복을 다시 받으면 기간만 이어질 뿐이에요.'),
  D('pr_service_2', 'priest', 'service', '포션은 상한까지만 채워드립니다. 가득 찬 병에 더 붓는 건 은화도, 은총도 낭비죠.'),
  D('pr_success_1', 'priest', 'success', '소금의 결계가 당신을 감쌉니다. 심연의 손길이 닿기 전에, 먼저 닿는 건 이 빛일 겁니다.'),
  D('pr_success_2', 'priest', 'success', '채워드렸습니다. 이 붉은 물약 한 모금이, 죽음과의 흥정에서 당신 편이 되어줄 거예요.'),
  D('pr_failure_1', 'priest', 'failure', '포션이 이미 가득합니다. 은화는 거두지 않겠어요. 필요할 때 다시 오세요.'),
  D('pr_failure_2', 'priest', 'failure', '은화가 부족하군요. 축복을 팔 수는 있어도, 빚으로 팔지는 않습니다.'),
  D('pr_lore_1', 'priest', 'lore', '우리는 소금을 숭배하지 않아요. 소금 아래 봉인된 것이 깨어나지 않기를 빌 뿐이죠.'),
  D('pr_lore_2', 'priest', 'lore', '이 성당의 종은 소금으로 주조했어요. 울릴 때마다 마을의 악몽이 한 겹씩 벗겨지죠.'),
  D('pr_farewell_1', 'priest', 'farewell', '가세요. 소금 안개 속에서도, 당신의 촛불만은 꺼지지 않기를.'),
  D('pr_farewell_2', 'priest', 'farewell', '돌아오실 때는 살아서 오세요. 이 성당은 장례보다 귀환을 더 좋아합니다.'),
]);

export const FALLBACK_DIALOGUE = Object.freeze({
  id: 'fallback', npcId: null, context: 'fallback',
  text: '소금 안개가 짙어 말이 닿지 않는다. 그래도 마을의 불빛은 꺼지지 않았다.',
});

export const DIALOGUE_CONTEXTS = Object.freeze(
  ['greeting', 'service', 'success', 'failure', 'lore', 'farewell'],
);

// ---------------------------------------------------------------------------
// 십진 은화 연산 (BigInt 기반). 실제 잔액 차감에 반올림/센트 절삭을 쓰지 않는다.
// 잔액은 십진 문자열로 보관해 287.2089609 같은 소수 정밀도를 그대로 유지한다.
// ---------------------------------------------------------------------------

const MAX_DECIMAL_DIGITS = 40;

function expandExponent(text) {
  const m = /^([+-]?)(\d+)(?:\.(\d+))?[eE]([+-]?\d+)$/.exec(text);
  if (!m) return text;
  const sign = m[1] === '-' ? '-' : '';
  const digits = m[2] + (m[3] || '');
  const point = m[2].length + Number(m[4]);
  if (!Number.isSafeInteger(point) || Math.abs(point) > MAX_DECIMAL_DIGITS) return null;
  let out;
  if (point <= 0) out = '0.' + '0'.repeat(-point) + digits;
  else if (point >= digits.length) out = digits + '0'.repeat(point - digits.length);
  else out = digits.slice(0, point) + '.' + digits.slice(point);
  return sign + out;
}

// number|string -> 정규 십진 문자열 | null (오염 입력은 null, 예외 없음)
export function parseDecimal(value) {
  let text;
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) return null;
    text = expandExponent(String(value));
    if (text === null) return null;
  } else if (typeof value === 'string') {
    text = value.trim();
    if (/[eE]/.test(text)) {
      text = expandExponent(text);
      if (text === null) return null;
    }
  } else {
    return null;
  }
  const m = /^([+-]?)(\d+)(?:\.(\d+))?$/.exec(text);
  if (!m) return null;
  const intPart = m[2].replace(/^0+(?=\d)/, '');
  const fracPart = (m[3] || '').replace(/0+$/, '');
  if (intPart.length + fracPart.length > MAX_DECIMAL_DIGITS) return null;
  const isZero = intPart === '0' && fracPart === '';
  const sign = m[1] === '-' && !isZero ? '-' : '';
  return sign + intPart + (fracPart ? '.' + fracPart : '');
}

function toScaled(decimalText) {
  const neg = decimalText.startsWith('-');
  const body = neg ? decimalText.slice(1) : decimalText;
  const dot = body.indexOf('.');
  const intPart = dot === -1 ? body : body.slice(0, dot);
  const fracPart = dot === -1 ? '' : body.slice(dot + 1);
  return { neg, digits: BigInt(intPart + fracPart), scale: fracPart.length };
}

function fromScaled(signedDigits, scale) {
  const neg = signedDigits < 0n;
  let digits = (neg ? -signedDigits : signedDigits).toString();
  if (scale > 0) {
    digits = digits.padStart(scale + 1, '0');
    const intPart = digits.slice(0, digits.length - scale);
    const fracPart = digits.slice(digits.length - scale).replace(/0+$/, '');
    const body = fracPart ? intPart + '.' + fracPart : intPart;
    return neg && body !== '0' ? '-' + body : body;
  }
  return (neg && digits !== '0' ? '-' : '') + digits;
}

function scaledValue(decimalText, targetScale) {
  const { neg, digits, scale } = toScaled(decimalText);
  const v = digits * 10n ** BigInt(targetScale - scale);
  return neg ? -v : v;
}

// a - b. 둘 다 유효한 십진이어야 하며, 아니면 null. 반올림 없음.
export function subtractDecimal(a, b) {
  const da = parseDecimal(a);
  const db = parseDecimal(b);
  if (da === null || db === null) return null;
  const scale = Math.max(toScaled(da).scale, toScaled(db).scale);
  return fromScaled(scaledValue(da, scale) - scaledValue(db, scale), scale);
}

// -1 | 0 | 1 | null(오염)
export function compareDecimal(a, b) {
  const da = parseDecimal(a);
  const db = parseDecimal(b);
  if (da === null || db === null) return null;
  const scale = Math.max(toScaled(da).scale, toScaled(db).scale);
  const va = scaledValue(da, scale);
  const vb = scaledValue(db, scale);
  return va < vb ? -1 : va > vb ? 1 : 0;
}

// 표시 전용 helper. 실제 차감에는 절대 쓰지 않는다.
export function formatSilverForDisplay(value) {
  const d = parseDecimal(value);
  if (d === null) return null;
  const neg = d.startsWith('-');
  const intPart = (neg ? d.slice(1) : d).split('.')[0];
  return (neg && intPart !== '0' ? '-' : '') + intPart;
}

// ---------------------------------------------------------------------------
// 입력 검증 / 복제 유틸 (오염 입력은 예외 없이 거부)
// ---------------------------------------------------------------------------

function isPlainObject(v) {
  if (v === null || typeof v !== 'object' || Array.isArray(v)) return false;
  const proto = Object.getPrototypeOf(v);
  return proto === Object.prototype || proto === null;
}

function deepClone(v) {
  return JSON.parse(JSON.stringify(v));
}

const RESERVED_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

function isValidId(v) {
  return typeof v === 'string' && v.length >= 1 && v.length <= 128 && !RESERVED_KEYS.has(v);
}

function isNonNegInt(v, max) {
  return typeof v === 'number' && Number.isSafeInteger(v) && v >= 0 && v <= max;
}

// payload 지문: 키 정렬 + 타입 태그. 순환/함수/BigInt 등은 예외를 던져 호출자가 거부.
function fingerprint(value, seen = new Set()) {
  if (value === null) return 'null';
  const t = typeof value;
  if (t === 'string') return 's:' + JSON.stringify(value);
  if (t === 'number') return 'n:' + (Number.isNaN(value) ? 'NaN' : String(value));
  if (t === 'boolean') return 'b:' + String(value);
  if (t === 'undefined') return 'u';
  if (Array.isArray(value) || isPlainObject(value)) {
    if (seen.has(value)) throw new Error('cycle');
    seen.add(value);
    try {
      if (Array.isArray(value)) {
        return 'a:[' + value.map((v) => fingerprint(v, seen)).join(',') + ']';
      }
      const keys = Object.keys(value).sort();
      return 'o:{' + keys.map((k) => JSON.stringify(k) + '=' + fingerprint(value[k], seen)).join(',') + '}';
    } finally {
      seen.delete(value);
    }
  }
  throw new Error('unsupported');
}

// ---------------------------------------------------------------------------
// 상태
// ---------------------------------------------------------------------------

export function createNpcServiceState(init = {}) {
  if (!isPlainObject(init)) return null;
  const silver = parseDecimal(init.silver === undefined ? '0' : init.silver);
  if (silver === null || silver.startsWith('-')) return null;
  const potionCap = init.potionCap === undefined ? 5 : init.potionCap;
  const potions = init.potions === undefined ? 0 : init.potions;
  if (!isNonNegInt(potionCap, 99) || potionCap < 1) return null;
  if (!isNonNegInt(potions, 99) || potions > potionCap) return null;
  return {
    version: NPC_SERVICES_VERSION,
    silver,
    potions,
    potionCap,
    blessings: [],
    equipment: {},
    ledger: {},
  };
}

function validateState(state) {
  if (!isPlainObject(state)) return null;
  if (state.version !== NPC_SERVICES_VERSION) return null;
  const silver = parseDecimal(state.silver);
  if (silver === null || silver.startsWith('-')) return null;
  if (!isNonNegInt(state.potionCap, 99) || state.potionCap < 1) return null;
  if (!isNonNegInt(state.potions, 99) || state.potions > state.potionCap) return null;
  if (!Array.isArray(state.blessings)) return null;
  for (const b of state.blessings) {
    if (!isPlainObject(b) || !Object.hasOwn(BLESSINGS, b.id)) return null;
    if (!isNonNegInt(b.grantedAtTick, Number.MAX_SAFE_INTEGER)) return null;
    if (!isNonNegInt(b.expiresAtTick, Number.MAX_SAFE_INTEGER)) return null;
    if (b.grantedAtTick >= b.expiresAtTick) return null;
    if (b.stacks !== 1) return null;
  }
  if (!isPlainObject(state.equipment) || !isPlainObject(state.ledger)) return null;
  for (const key of Object.keys(state.ledger)) {
    if (RESERVED_KEYS.has(key)) return null;
    const entry = state.ledger[key];
    if (!isPlainObject(entry) || typeof entry.fingerprint !== 'string') return null;
    if (!isPlainObject(entry.result)) return null;
  }
  // JSON으로 안전하게 복제 가능한 상태만 허용 (순환/BigInt 등 오염 차단)
  try {
    const clone = deepClone(state);
    clone.silver = silver;
    return clone;
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------
// 대사 선택 (결정론적, 키 불필요)
// ---------------------------------------------------------------------------

function hashSeed(seed) {
  const text = String(seed);
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function listDialogues(npcId, context) {
  return DIALOGUES.filter(
    (d) => (npcId === undefined || d.npcId === npcId)
      && (context === undefined || d.context === context),
  );
}

// options: { seed?: string|number, index?: number, rng?: (()=>number)|{next():number} }
// 무효 RNG(NaN/범위 밖/예외/잘못된 형태)는 fallback 대사로 일관 처리. 보상 대체 없음.
export function getDialogue(npcId, context = 'greeting', options = {}) {
  const opts = isPlainObject(options) ? options : {};
  const pool = listDialogues(npcId, context);
  if (pool.length === 0) {
    return { ok: false, code: 'UNKNOWN_NPC_OR_CONTEXT', dialogue: FALLBACK_DIALOGUE, fallback: true };
  }
  const hasRng = opts.rng !== undefined && opts.rng !== null;
  if (hasRng) {
    let value;
    try {
      if (typeof opts.rng === 'function') value = opts.rng();
      else if (typeof opts.rng === 'object' && typeof opts.rng.next === 'function') value = opts.rng.next();
      else value = NaN;
    } catch {
      value = NaN;
    }
    if (typeof value !== 'number' || !Number.isFinite(value) || value < 0 || value >= 1) {
      return { ok: true, code: 'OK_FALLBACK_RNG', dialogue: pool[0], fallback: true };
    }
    const idx = Math.floor(value * pool.length);
    return { ok: true, code: 'OK', dialogue: pool[idx], fallback: false };
  }
  if (opts.index !== undefined) {
    if (!Number.isSafeInteger(opts.index)) {
      return { ok: true, code: 'OK_FALLBACK_INDEX', dialogue: pool[0], fallback: true };
    }
    const idx = ((opts.index % pool.length) + pool.length) % pool.length;
    return { ok: true, code: 'OK', dialogue: pool[idx], fallback: false };
  }
  const seed = opts.seed === undefined ? `${npcId}:${context}` : opts.seed;
  if (typeof seed !== 'string' && typeof seed !== 'number') {
    return { ok: true, code: 'OK_FALLBACK_SEED', dialogue: pool[0], fallback: true };
  }
  const idx = hashSeed(seed) % pool.length;
  return { ok: true, code: 'OK', dialogue: pool[idx], fallback: false };
}

function serviceDialogue(npcId, ok, requestId) {
  return getDialogue(npcId, ok ? 'success' : 'failure', { seed: String(requestId) }).dialogue;
}

// ---------------------------------------------------------------------------
// 서비스 공통 골격: 멱등 원장 + 원자 반환
// ---------------------------------------------------------------------------

function failure(code, stateClone, npcId, requestId, extra = {}) {
  return {
    ok: false, code, replayed: false,
    charged: '0', chargedNow: '0',
    state: stateClone,
    dialogue: npcId ? serviceDialogue(npcId, false, requestId) : FALLBACK_DIALOGUE,
    ...extra,
  };
}

// handler(stateClone) -> { ok:true, cost, apply(newState)->resultFields }
//                      | { ok:false, code, extra? }
function runService(state, request, npcId, service, handler) {
  const base = validateState(state);
  if (base === null) {
    return {
      ok: false, code: 'INVALID_STATE', replayed: false,
      charged: '0', chargedNow: '0', state: null, dialogue: FALLBACK_DIALOGUE,
    };
  }
  if (!isPlainObject(request) || !isValidId(request.requestId)) {
    return failure('INVALID_REQUEST', base, npcId, 'invalid');
  }
  const { requestId, ...payload } = request;
  let fp;
  try {
    fp = fingerprint({ service, payload });
  } catch {
    return failure('INVALID_INPUT', base, npcId, requestId);
  }
  const existing = base.ledger[requestId];
  if (existing) {
    if (existing.fingerprint !== fp) {
      return failure('REQUEST_ID_CONFLICT', base, npcId, requestId);
    }
    // 성공 재전송 replay: 재차감/중복 지급 없음
    return {
      ...deepClone(existing.result),
      ok: true, code: 'OK', replayed: true,
      chargedNow: '0', state: base,
    };
  }
  const verdict = handler(base, request);
  if (!verdict.ok) {
    return failure(verdict.code, base, npcId, requestId, verdict.extra || {});
  }
  if (compareDecimal(base.silver, verdict.cost) < 0) {
    return failure('INSUFFICIENT_SILVER', base, npcId, requestId, { cost: verdict.cost });
  }
  const newState = deepClone(base);
  newState.silver = subtractDecimal(base.silver, verdict.cost);
  const fields = verdict.apply(newState);
  const stored = {
    service, requestId,
    charged: verdict.cost,
    silverAfter: newState.silver,
    dialogue: serviceDialogue(npcId, true, requestId),
    ...fields,
  };
  newState.ledger[requestId] = { fingerprint: fp, result: deepClone(stored) };
  return {
    ok: true, code: 'OK', replayed: false,
    chargedNow: verdict.cost,
    ...deepClone(stored),
    state: newState,
  };
}

// ---------------------------------------------------------------------------
// 대장장이: 장비 수리
// ---------------------------------------------------------------------------

export function quoteRepair(item) {
  if (!isPlainObject(item) || !isValidId(item.id)) return { ok: false, code: 'NO_TARGET' };
  if (!isNonNegInt(item.maxDurability, 100000) || item.maxDurability < 1) {
    return { ok: false, code: 'INVALID_INPUT' };
  }
  if (!isNonNegInt(item.durability, 100000) || item.durability > item.maxDurability) {
    return { ok: false, code: 'INVALID_INPUT' };
  }
  const missing = item.maxDurability - item.durability;
  if (missing === 0) return { ok: false, code: 'REPAIR_NOT_NEEDED', missing: 0 };
  const cost = String(
    Number(SERVICE_PRICES_TEST_HYPOTHESIS.repairBaseSilver)
    + Number(SERVICE_PRICES_TEST_HYPOTHESIS.repairPerMissingDurabilitySilver) * missing,
  );
  return { ok: true, code: 'OK', missing, cost };
}

export function repairEquipment(state, request) {
  return runService(state, request, 'blacksmith', 'repair', (base, req) => {
    if (req.item === undefined || req.item === null) return { ok: false, code: 'NO_TARGET' };
    const quote = quoteRepair(req.item);
    if (!quote.ok) return { ok: false, code: quote.code };
    return {
      ok: true, cost: quote.cost,
      apply(newState) {
        const repaired = { ...deepClone(req.item), durability: req.item.maxDurability };
        newState.equipment[req.item.id] = deepClone(repaired);
        return { item: repaired, missing: quote.missing };
      },
    };
  });
}

// ---------------------------------------------------------------------------
// 감정사: #95 relic_appraisal 연결점만 반환. 가격 책정/차감/원장 없음.
// ---------------------------------------------------------------------------

export function routeAppraisal(item) {
  const reject = (code) => ({
    ok: false, code, charged: '0', chargedNow: '0',
    price: null, deduction: null, descriptor: null,
    dialogue: serviceDialogue('appraiser', false, isPlainObject(item) ? item.id : 'invalid'),
  });
  if (!isPlainObject(item) || !isValidId(item.id)) return reject('INVALID_INPUT');
  const identified = item.identified;
  const unidentified = item.unidentified;
  if (identified !== undefined && typeof identified !== 'boolean') return reject('INVALID_INPUT');
  if (unidentified !== undefined && typeof unidentified !== 'boolean') return reject('INVALID_INPUT');
  if (identified === true && unidentified === true) return reject('INVALID_INPUT');
  const isLegendary = item.rarity === 'legendary';
  const isSet = item.isSet === true || item.setPiece === true || item.rarity === 'set';
  if (item.isSet !== undefined && typeof item.isSet !== 'boolean') return reject('INVALID_INPUT');
  if (item.setPiece !== undefined && typeof item.setPiece !== 'boolean') return reject('INVALID_INPUT');
  if (item.rarity !== undefined && typeof item.rarity !== 'string') return reject('INVALID_INPUT');
  if (identified === true || unidentified === false) return reject('ALREADY_APPRAISED');
  if (!isLegendary && !isSet) return reject('NOT_APPRAISABLE');
  if (identified !== false && unidentified !== true) return reject('NOT_UNIDENTIFIED');
  const reason = isLegendary && isSet
    ? 'unidentified_legendary_set'
    : isLegendary ? 'unidentified_legendary' : 'unidentified_set';
  return {
    ok: true, code: 'OK', charged: '0', chargedNow: '0',
    price: null, deduction: null,
    descriptor: {
      ...APPRAISAL_ROUTE,
      itemId: item.id,
      reason,
      rarity: item.rarity === undefined ? null : item.rarity,
      isSet,
    },
    dialogue: serviceDialogue('appraiser', true, item.id),
  };
}

// 상태와 함께 호출해도 state는 그대로(복제본) 반환되고 원장에 기록되지 않는다.
export function requestAppraisal(state, request) {
  const base = validateState(state);
  if (base === null) {
    return {
      ok: false, code: 'INVALID_STATE', charged: '0', chargedNow: '0',
      price: null, deduction: null, descriptor: null, state: null,
      dialogue: FALLBACK_DIALOGUE,
    };
  }
  const item = isPlainObject(request) ? request.item : undefined;
  return { ...routeAppraisal(item), state: base };
}

// ---------------------------------------------------------------------------
// 사제: 포션 보충 / 축복
// ---------------------------------------------------------------------------

export function quotePotionRefill(state, count) {
  const base = validateState(state);
  if (base === null) return { ok: false, code: 'INVALID_STATE' };
  const space = base.potionCap - base.potions;
  if (space === 0) return { ok: false, code: 'POTION_FULL', space: 0 };
  const wanted = count === undefined ? space : count;
  if (!isNonNegInt(wanted, 99) || wanted < 1) return { ok: false, code: 'INVALID_INPUT' };
  if (wanted > space) return { ok: false, code: 'POTION_CAP_EXCEEDED', space };
  return {
    ok: true, code: 'OK', count: wanted, space,
    cost: String(Number(SERVICE_PRICES_TEST_HYPOTHESIS.potionEachSilver) * wanted),
  };
}

export function refillPotions(state, request) {
  return runService(state, request, 'priest', 'potion_refill', (base, req) => {
    const quote = quotePotionRefill(base, req.count);
    if (!quote.ok) return { ok: false, code: quote.code };
    return {
      ok: true, cost: quote.cost,
      apply(newState) {
        newState.potions += quote.count;
        return { potionsAdded: quote.count, potionsAfter: newState.potions };
      },
    };
  });
}

export function quoteBlessing(blessingId) {
  if (typeof blessingId !== 'string' || !Object.hasOwn(BLESSINGS, blessingId)) {
    return { ok: false, code: 'UNKNOWN_BLESSING' };
  }
  return {
    ok: true, code: 'OK',
    cost: SERVICE_PRICES_TEST_HYPOTHESIS.blessingSilver[blessingId],
    blessing: BLESSINGS[blessingId],
  };
}

// 축복 규칙: 같은 축복은 중첩되지 않는다(stacks=1 고정). 활성 중 재수령하면
// 만료 시점부터 기간이 연장되고, 만료 후 재수령하면 현재 시점부터 새로 시작한다.
// 서로 다른 축복은 공존한다.
export function receiveBlessing(state, request) {
  return runService(state, request, 'priest', 'blessing', (base, req) => {
    const quote = quoteBlessing(req.blessingId);
    if (!quote.ok) return { ok: false, code: quote.code };
    const nowTick = req.nowTick === undefined ? 0 : req.nowTick;
    if (!isNonNegInt(nowTick, Number.MAX_SAFE_INTEGER - 1000)) {
      return { ok: false, code: 'INVALID_INPUT' };
    }
    return {
      ok: true, cost: quote.cost,
      apply(newState) {
        const def = BLESSINGS[req.blessingId];
        const existing = newState.blessings.find((b) => b.id === req.blessingId);
        const active = existing && existing.expiresAtTick > nowTick;
        const from = active ? existing.expiresAtTick : nowTick;
        const entry = {
          id: def.id, name: def.name, stacks: 1,
          effect: { ...def.effect },
          grantedAtTick: nowTick,
          expiresAtTick: from + def.durationTicks,
        };
        if (existing) Object.assign(existing, entry);
        else newState.blessings.push(entry);
        return { blessing: deepClone(entry), renewed: Boolean(active) };
      },
    };
  });
}

// 활성 구간은 반개구간 [grantedAtTick, expiresAtTick): 수령 전 틱에서는
// 아직 활성이 아니고, 만료 틱에서는 이미 활성이 아니다.
export function activeBlessings(state, nowTick = 0) {
  const base = validateState(state);
  if (base === null || !isNonNegInt(nowTick, Number.MAX_SAFE_INTEGER)) return null;
  return base.blessings.filter(
    (b) => b.grantedAtTick <= nowTick && nowTick < b.expiresAtTick,
  );
}
