export const MODULE_ID = 'ai_dialogue_bridge_v1';
export const VERSION = '1.0.0';

const ALLOWED_TIMES = Object.freeze(['morning', 'day', 'dusk', 'night']);
const ALLOWED_WEATHER = Object.freeze(['clear', 'rain', 'siege']);

const NPC_DIALOGUES = Object.create(null);
NPC_DIALOGUES.village_chief = Object.freeze({
  labelKo: '촌장',
  clear: Object.freeze([
    '아버님이 남기신 편지에는 꺼져가는 등불의 비밀이 적혀 있네.',
    '마을 광장 모닥불이 타오르는 한, 우리는 아직 무너지지 않네.',
  ]),
  rain: Object.freeze([
    '빗속에서도 등불을 지켜야 하네. 젖은 길 조심하게.',
  ]),
  siege: Object.freeze([
    '성문 쪽 방어선을 단단히 지키게! 주민들을 안쪽 광장으로 모았네.',
  ]),
});
NPC_DIALOGUES.blacksmith_bran = Object.freeze({
  labelKo: '대장장이 브란',
  clear: Object.freeze([
    '아버지 유품의 불꽃이 아직 살아 있군. 언제든 담금질을 맡기게.',
    '철과 땀은 거짓말을 하지 않아. 장비 상태는 항상 챙기라고.',
  ]),
  rain: Object.freeze([
    '습한 날엔 강철에 녹이 슬기 쉽지. 이리 가져와, 손봐줄 테니.',
  ]),
  siege: Object.freeze([
    '공성 망치와 화살촉은 충분히 쌓아뒀다! 나가서 막아내자!',
  ]),
});
NPC_DIALOGUES.inn_ashboar = Object.freeze({
  labelKo: '여관 「잿빛 멧돼지」 주인',
  clear: Object.freeze([
    '따뜻한 스튜 한 그릇 하고 가시오. 먼 길 떠나기 전엔 속을 채워야지.',
    '오늘 밤 여관 화롯가는 비워 뒀으니 편히 쉬다 가시오.',
  ]),
  rain: Object.freeze([
    '비에 젖어 들어오는 손님이 많군. 난로 옆자리로 오시오.',
  ]),
  siege: Object.freeze([
    '부상자는 모두 여관 안쪽으로 옮겼소. 제발 성문을 지켜 주시오!',
  ]),
});
NPC_DIALOGUES.general_merchant = Object.freeze({
  labelKo: '만물상',
  clear: Object.freeze([
    '물약과 등불 기름, 넉넉히 준비해 뒀습니다.',
    '필드 대장들 소문이 심상치 않더군요. 회복약은 꼭 챙기세요.',
  ]),
  rain: Object.freeze([
    '비바람 치는 날엔 방수 망토와 기름 등불이 최고죠.',
  ]),
  siege: Object.freeze([
    '오늘은 값 따지지 않겠습니다! 필요한 물약은 다 가져가세요!',
  ]),
});
NPC_DIALOGUES.campfire_dog_ash = Object.freeze({
  labelKo: '모닥불 강아지 잿빛',
  clear: Object.freeze([
    '멍! (꼬리를 흔들며 모닥불 주위를 맴돈다.)',
    '낑낑! (동쪽 들판 쪽을 가리키며 냄새를 킁킁 맡는다.)',
  ]),
  rain: Object.freeze([
    '낑... (젖은 털을 털며 주인 망토 아래로 파고든다.)',
  ]),
  siege: Object.freeze([
    '크르르, 멍! (성문 쪽을 향해 힘차게 짖는다.)',
  ]),
});
NPC_DIALOGUES.goddess_choco = Object.freeze({
  labelKo: '초코여신',
  clear: Object.freeze([
    '용사여, 꺼져가는 등불을 다시 밝혀 어둠을 몰아내어라.',
  ]),
  rain: Object.freeze([
    '빗줄기 너머에도 달빛과 별빛은 변함없이 그대를 비추리라.',
  ]),
  siege: Object.freeze([
    '두려워하지 말라. 그대의 유품 속 여명의 불꽃이 깨어날 때다.',
  ]),
});

function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function readOwnValue(obj, key) {
  if (obj === null || typeof obj !== 'object') return { ok: false, reason: 'INVALID_OBJECT' };
  let desc;
  try {
    desc = Object.getOwnPropertyDescriptor(obj, key);
  } catch {
    return { ok: false, reason: 'PROXY_TRAP_ERROR' };
  }
  if (!desc) return { ok: true, exists: false, value: undefined };
  if (typeof desc.get === 'function' || typeof desc.set === 'function') {
    return { ok: false, reason: 'ACCESSOR_FORBIDDEN' };
  }
  return { ok: true, exists: true, value: desc.value };
}

function deepFreeze(value) {
  if (value === null || typeof value !== 'object' || Object.isFrozen(value)) return value;
  Object.freeze(value);
  const keys = Object.keys(value);
  for (let i = 0; i < keys.length; i += 1) deepFreeze(value[keys[i]]);
  return value;
}

export function resolveDynamicDialogue(input) {
  if (!input || typeof input !== 'object') {
    return deepFreeze({ ok: false, reason: 'INVALID_INPUT' });
  }
  const rNpc = readOwnValue(input, 'npcId');
  const rTime = readOwnValue(input, 'timeOfDay');
  const rWeather = readOwnValue(input, 'weather');
  const rAct = readOwnValue(input, 'act');
  const rSeed = readOwnValue(input, 'seed');
  if (!rNpc.ok || !rTime.ok || !rWeather.ok || !rAct.ok || !rSeed.ok) {
    return deepFreeze({ ok: false, reason: 'ACCESSOR_OR_PROXY_FORBIDDEN' });
  }
  if (typeof rNpc.value !== 'string' || !Object.prototype.hasOwnProperty.call(NPC_DIALOGUES, rNpc.value)) {
    return deepFreeze({ ok: false, reason: 'UNKNOWN_NPC_ID' });
  }
  const timeOfDay = rTime.exists ? rTime.value : 'day';
  if (typeof timeOfDay !== 'string' || ALLOWED_TIMES.indexOf(timeOfDay) === -1) {
    return deepFreeze({ ok: false, reason: 'INVALID_TIME_OF_DAY' });
  }
  const weather = rWeather.exists ? rWeather.value : 'clear';
  if (typeof weather !== 'string' || ALLOWED_WEATHER.indexOf(weather) === -1) {
    return deepFreeze({ ok: false, reason: 'INVALID_WEATHER' });
  }
  const act = rAct.exists ? rAct.value : 1;
  if (!Number.isInteger(act) || act < 1 || act > 5) {
    return deepFreeze({ ok: false, reason: 'INVALID_ACT' });
  }
  const seed = rSeed.exists ? rSeed.value : 777;
  if (!Number.isInteger(seed) || seed < 0 || seed > 0xffffffff) {
    return deepFreeze({ ok: false, reason: 'INVALID_SEED' });
  }

  const profile = NPC_DIALOGUES[rNpc.value];
  const pool = profile[weather] || profile.clear;
  const rng = mulberry32((seed + act * 31 + ALLOWED_TIMES.indexOf(timeOfDay) * 17) >>> 0);
  const idx = Math.floor(rng() * pool.length);
  const text = pool[idx];

  const tone = weather === 'siege' ? 'urgent' : (timeOfDay === 'night' ? 'hushed' : 'warm');

  return deepFreeze({
    ok: true,
    moduleId: MODULE_ID,
    version: VERSION,
    npcId: rNpc.value,
    labelKo: profile.labelKo,
    timeOfDay,
    weather,
    act,
    tone,
    lineKo: text,
  });
}
