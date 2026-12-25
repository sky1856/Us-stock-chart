export const MODULE_ID = 'ai_inn_rumor_generator_v1';
export const VERSION = '1.0.0';

const RUMOR_POOL = Object.freeze([
  Object.freeze({ id: 'rumor_ash_fang', act: 1, category: 'field_boss', textKo: '동쪽 들판에 잿빛 송곳니가 다시 모습을 드러냈다고 하오.' }),
  Object.freeze({ id: 'rumor_crypt', act: 1, category: 'dungeon', textKo: '잊혀진 지하 묘지 입구의 등불이 밤마다 흔들린다더군.' }),
  Object.freeze({ id: 'rumor_vein_giant', act: 2, category: 'field_boss', textKo: '숨겨진 광맥 굴 근처에서 녹슨 곡괭이 거인이 포효했소.' }),
  Object.freeze({ id: 'rumor_swamp_knight', act: 3, category: 'field_boss', textKo: '안개 낀 늪에 흑기사가 출몰하니 밤길은 피하는 게 좋겠소.' }),
  Object.freeze({ id: 'rumor_ash_commander', act: 4, category: 'field_boss', textKo: '잿빛 사령관이 외곽 성채로 병력을 모으는 중이라오.' }),
  Object.freeze({ id: 'rumor_arden_siege', act: 5, category: 'story', textKo: '아르덴 왕성 앞마당에 검은 소금 결정이 솟아올랐다는 소문이오.' }),
]);

const MERCHANT_ROTATION = Object.freeze([
  Object.freeze({ id: 'herb_peddler', labelKo: '약초 행상인', specialty: 'potion' }),
  Object.freeze({ id: 'lantern_smith', labelKo: '등불 장인', specialty: 'lantern_oil' }),
  Object.freeze({ id: 'relic_broker', labelKo: '고물 유품상', specialty: 'salvage_gem' }),
]);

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

export function generateInnMorningBrief(input) {
  if (!input || typeof input !== 'object') {
    return deepFreeze({ ok: false, reason: 'INVALID_INPUT' });
  }
  const rMorning = readOwnValue(input, 'morning');
  const rAct = readOwnValue(input, 'act');
  const rDay = readOwnValue(input, 'day');
  const rSeed = readOwnValue(input, 'seed');
  if (!rMorning.ok || !rAct.ok || !rDay.ok || !rSeed.ok) {
    return deepFreeze({ ok: false, reason: 'ACCESSOR_OR_PROXY_FORBIDDEN' });
  }
  if (rMorning.value !== true) {
    return deepFreeze({ ok: false, reason: 'NOT_MORNING_REST' });
  }
  const act = rAct.exists ? rAct.value : 1;
  const day = rDay.exists ? rDay.value : 1;
  const seed = rSeed.exists ? rSeed.value : 6201;
  if (!Number.isInteger(act) || act < 1 || act > 5) {
    return deepFreeze({ ok: false, reason: 'INVALID_ACT' });
  }
  if (!Number.isInteger(day) || day < 1 || day > 99999) {
    return deepFreeze({ ok: false, reason: 'INVALID_DAY' });
  }
  if (!Number.isInteger(seed) || seed < 0 || seed > 0xffffffff) {
    return deepFreeze({ ok: false, reason: 'INVALID_SEED' });
  }

  const eligible = RUMOR_POOL.filter((r) => r.act <= act);
  const rng = mulberry32((seed + day * 53 + act * 19) >>> 0);
  const rumor = eligible[Math.floor(rng() * eligible.length)];
  const merchant = MERCHANT_ROTATION[(day - 1) % MERCHANT_ROTATION.length];

  return deepFreeze({
    ok: true,
    moduleId: MODULE_ID,
    version: VERSION,
    innId: 'inn_ashboar',
    day,
    act,
    rumor,
    wanderingMerchant: merchant,
  });
}
