export const MODULE_ID = 'npc_daily_schedule_v1';
export const VERSION = '1.0.0';

export const TIME_PHASES = Object.freeze(['morning', 'day', 'evening', 'night']);
export const WEATHER_MODES = Object.freeze(['clear', 'rain']);
export const ALERT_MODES = Object.freeze(['peace', 'siege']);

export const NPC_SCHEDULES = Object.freeze({
  blacksmith_bran: Object.freeze({
    id: 'blacksmith_bran',
    nameKo: '대장장이 브란',
    role: 'blacksmith',
    routine: Object.freeze({
      morning: Object.freeze({ location: 'forge_yard', action: 'light_furnace' }),
      day: Object.freeze({ location: 'forge_anvil', action: 'hammer_steel' }),
      evening: Object.freeze({ location: 'inn_hall', action: 'drink_ale' }),
      night: Object.freeze({ location: 'forge_quarters', action: 'sleep' }),
    }),
    rainOverride: Object.freeze({ location: 'forge_canopy', action: 'sharpen_indoors' }),
    siegeOverride: Object.freeze({ location: 'west_gate_armory', action: 'supply_weapons' }),
  }),
  innkeeper_mira: Object.freeze({
    id: 'innkeeper_mira',
    nameKo: '여관 주인 미라',
    role: 'innkeeper',
    routine: Object.freeze({
      morning: Object.freeze({ location: 'inn_kitchen', action: 'brew_soup' }),
      day: Object.freeze({ location: 'inn_counter', action: 'serve_guests' }),
      evening: Object.freeze({ location: 'inn_hall', action: 'light_lanterns' }),
      night: Object.freeze({ location: 'inn_counter', action: 'lock_doors' }),
    }),
    rainOverride: null,
    siegeOverride: Object.freeze({ location: 'inn_cellar', action: 'shelter_villagers' }),
  }),
  merchant_tomas: Object.freeze({
    id: 'merchant_tomas',
    nameKo: '만물상 토마스',
    role: 'merchant',
    routine: Object.freeze({
      morning: Object.freeze({ location: 'market_stall', action: 'unpack_crates' }),
      day: Object.freeze({ location: 'market_stall', action: 'trade_goods' }),
      evening: Object.freeze({ location: 'market_stall', action: 'count_ledger' }),
      night: Object.freeze({ location: 'merchant_house', action: 'sleep' }),
    }),
    rainOverride: Object.freeze({ location: 'market_awning', action: 'cover_crates' }),
    siegeOverride: Object.freeze({ location: 'inn_cellar', action: 'protect_supplies' }),
  }),
  campfire_dog: Object.freeze({
    id: 'campfire_dog',
    nameKo: '모닥불 강아지',
    role: 'pet',
    routine: Object.freeze({
      morning: Object.freeze({ location: 'village_plaza', action: 'greet_pilgrims' }),
      day: Object.freeze({ location: 'inn_porch', action: 'nap_sunbeam' }),
      evening: Object.freeze({ location: 'campfire', action: 'sit_by_fire' }),
      night: Object.freeze({ location: 'inn_porch', action: 'guard_sleep' }),
    }),
    rainOverride: Object.freeze({ location: 'inn_porch', action: 'shelter_rain' }),
    siegeOverride: Object.freeze({ location: 'inn_hall', action: 'bark_alert' }),
  }),
});

function deepFreeze(value) {
  if (value === null || typeof value !== 'object' || Object.isFrozen(value)) return value;
  Object.freeze(value);
  const keys = Object.keys(value);
  for (let i = 0; i < keys.length; i += 1) deepFreeze(value[keys[i]]);
  return value;
}

export function getTimePhase(hour) {
  if (typeof hour !== 'number' || !Number.isFinite(hour) || hour < 0 || hour >= 24) {
    return deepFreeze({ ok: false, reason: 'INVALID_HOUR' });
  }
  const h = Math.floor(hour);
  let phase = 'night';
  if (h >= 6 && h < 11) phase = 'morning';
  else if (h >= 11 && h < 18) phase = 'day';
  else if (h >= 18 && h < 22) phase = 'evening';
  return deepFreeze({ ok: true, hour: h, phase });
}

export function resolveNpcActivity(npcId, context) {
  if (typeof npcId !== 'string' || !NPC_SCHEDULES[npcId]) {
    return deepFreeze({ ok: false, reason: 'UNKNOWN_NPC' });
  }
  if (!context || typeof context !== 'object') {
    return deepFreeze({ ok: false, reason: 'INVALID_CONTEXT' });
  }
  const phaseInfo = getTimePhase(context.hour);
  if (!phaseInfo.ok) return phaseInfo;
  const weather = context.weather === undefined ? 'clear' : context.weather;
  const alert = context.alert === undefined ? 'peace' : context.alert;
  if (!WEATHER_MODES.includes(weather)) {
    return deepFreeze({ ok: false, reason: 'INVALID_WEATHER' });
  }
  if (!ALERT_MODES.includes(alert)) {
    return deepFreeze({ ok: false, reason: 'INVALID_ALERT' });
  }

  const npc = NPC_SCHEDULES[npcId];
  let source = 'routine';
  let chosen = npc.routine[phaseInfo.phase];

  if (alert === 'siege' && npc.siegeOverride) {
    source = 'siege_override';
    chosen = npc.siegeOverride;
  } else if (weather === 'rain' && npc.rainOverride && phaseInfo.phase !== 'night') {
    source = 'rain_override';
    chosen = npc.rainOverride;
  }

  return deepFreeze({
    ok: true,
    moduleId: MODULE_ID,
    version: VERSION,
    npcId: npc.id,
    nameKo: npc.nameKo,
    timePhase: phaseInfo.phase,
    weather,
    alert,
    source,
    location: chosen.location,
    action: chosen.action,
  });
}

export function resolveVillageSnapshot(context) {
  if (!context || typeof context !== 'object') {
    return deepFreeze({ ok: false, reason: 'INVALID_CONTEXT' });
  }
  const ids = Object.keys(NPC_SCHEDULES);
  const entries = [];
  for (let i = 0; i < ids.length; i += 1) {
    const r = resolveNpcActivity(ids[i], context);
    if (!r.ok) return r;
    entries.push(r);
  }
  return deepFreeze({
    ok: true,
    moduleId: MODULE_ID,
    version: VERSION,
    count: entries.length,
    entries,
  });
}
