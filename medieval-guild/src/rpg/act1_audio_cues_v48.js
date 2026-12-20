// BBB8: Act 1 ambient / combat audio cue mapping (pure data + planning).
// No DOM, no AudioContext, no Math.random. Numbers are test hypotheses;
// actual playback, mixing and device behaviour are integration concerns.
export const VERIFICATION_LEVELS = Object.freeze({
  MODULE: 'module', INTEGRATION: 'integration', DEVICE: 'device',
});
export const CATEGORIES = Object.freeze(['environment', 'combat', 'boss', 'ui', 'story']);
export const CHANNELS = Object.freeze(['ambient', 'sfx', 'voice', 'ui', 'music']);
export const ZONES = Object.freeze(['any', 'arden_town', 'blood_wasteland', 'cursed_forest', 'catacomb', 'blood_corridor', 'abyss_altar']);
export const TRIGGERS = Object.freeze([
  'zone_enter', 'weather_rain', 'weather_clear', 'npc_talk', 'forge_use',
  'weapon_swing', 'weapon_hit', 'weapon_block', 'bow_shoot', 'spell_cast',
  'potion_drink', 'level_up', 'quest_complete', 'loot_pickup', 'player_hurt',
  'enemy_death', 'boss_spawn', 'boss_phase', 'boss_death', 'gate_open',
  'cutscene_start', 'footstep', 'ui_click', 'ambient_loop',
]);
const CUE_KEYS = ['id','labelKo','category','channel','zone','trigger','loop','volumeDb','fadeInMs','fadeOutMs','cooldownMs','maxVoices','priority','duckingDb','spatial','maxDistanceM','variants'];
const PLAN_KEYS = ['cueId','zone','trigger','nowMs','lastPlayedMs','activeVoices','masterVolume','muted','distanceM','variantSeed'];
const ID_RE = /^[a-z][a-z0-9_]{2,47}$/;
const KO_RE = /^[가-힣][가-힣0-9 ·\-]{0,23}$/;

function snapshot(value, keys) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const out = {};
  for (const k of Object.getOwnPropertyNames(value)) {
    if (!keys.includes(k)) return null;
    const d = Object.getOwnPropertyDescriptor(value, k);
    if (!d || !('value' in d)) return null; // accessor: never invoke getter
    out[k] = d.value;
  }
  return out;
}
function snapArray(value) {
  if (!Array.isArray(value)) return null;
  const out = [];
  for (let i = 0; i < value.length; i++) {
    const d = Object.getOwnPropertyDescriptor(value, String(i));
    if (!d || !('value' in d)) return null; // hole or accessor
    out.push(d.value);
  }
  return out;
}
const fin = (v, lo, hi) => typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi;
const intIn = (v, lo, hi) => Number.isSafeInteger(v) && v >= lo && v <= hi;

function cue(id, labelKo, category, channel, zone, trigger, loop, volumeDb, fadeInMs, fadeOutMs, cooldownMs, maxVoices, priority, duckingDb, spatial, maxDistanceM, variants) {
  return Object.freeze({ id, labelKo, category, channel, zone, trigger, loop, volumeDb, fadeInMs, fadeOutMs, cooldownMs, maxVoices, priority, duckingDb, spatial, maxDistanceM, variants });
}
export const AUDIO_CUES = Object.freeze([
  cue('town_bell','마을 종소리','environment','ambient','arden_town','ambient_loop',true,-18,800,1200,0,1,4,0,false,0,2),
  cue('rain_light','약한 빗소리','environment','ambient','any','weather_rain',true,-20,1500,1500,0,1,3,0,false,0,1),
  cue('rain_heavy','거센 빗소리','environment','ambient','cursed_forest','weather_rain',true,-14,1200,1200,0,1,4,-3,false,0,1),
  cue('wind_wasteland','황무지 바람','environment','ambient','blood_wasteland','ambient_loop',true,-16,2000,2000,0,1,3,0,false,0,2),
  cue('market_murmur','시장 웅성거림','environment','ambient','arden_town','ambient_loop',true,-22,1000,1000,0,1,2,0,false,0,2),
  cue('tavern_lute','주점 류트','environment','music','arden_town','ambient_loop',true,-20,1500,1500,0,1,2,-2,false,0,2),
  cue('forge_hammer','대장간 망치','environment','sfx','arden_town','forge_use',false,-12,20,120,900,2,5,0,true,25,3),
  cue('river_stream','개울 물소리','environment','ambient','cursed_forest','ambient_loop',true,-19,1200,1200,0,1,2,0,true,30,1),
  cue('forest_birds','숲 새소리','environment','ambient','cursed_forest','weather_clear',true,-24,1000,1000,0,1,1,0,false,0,4),
  cue('dungeon_drip','지하 물방울','environment','ambient','catacomb','ambient_loop',true,-21,800,800,0,1,3,0,true,20,3),
  cue('torch_crackle','횃불 타는 소리','environment','ambient','blood_corridor','ambient_loop',true,-23,600,600,0,2,2,0,true,15,2),
  cue('gate_creak','성문 삐걱임','story','sfx','arden_town','gate_open',false,-10,50,400,3000,1,7,-4,true,40,2),
  cue('sword_swing','검기 휘두름','combat','sfx','any','weapon_swing',false,-11,5,80,180,4,6,0,true,20,4),
  cue('sword_hit','검격 명중','combat','sfx','any','weapon_hit',false,-8,5,150,150,4,7,0,true,20,4),
  cue('shield_block','방패 막기','combat','sfx','any','weapon_block',false,-9,5,200,250,3,7,0,true,20,3),
  cue('bow_shoot','활 시위','combat','sfx','any','bow_shoot',false,-13,5,100,220,4,6,0,true,25,3),
  cue('spell_cast','주문 시전','combat','sfx','any','spell_cast',false,-12,30,300,350,3,6,-2,true,25,3),
  cue('player_hurt','피격 신음','combat','voice','any','player_hurt',false,-10,10,250,600,1,8,-3,false,0,3),
  cue('enemy_death','적 쓰러짐','combat','sfx','any','enemy_death',false,-12,10,400,300,4,6,0,true,25,4),
  cue('azgorath_roar','아즈고라스 포효','boss','voice','abyss_altar','boss_spawn',false,-3,100,900,8000,1,10,-9,true,60,2),
  cue('azgorath_phase','아즈고라스 각성','boss','voice','abyss_altar','boss_phase',false,-5,80,700,5000,1,9,-7,true,60,2),
  cue('boss_death_sting','보스 처치 울림','boss','music','abyss_altar','boss_death',false,-6,50,1500,10000,1,10,-8,false,0,1),
  cue('potion_drink','물약 마시기','ui','sfx','any','potion_drink',false,-14,10,200,500,1,5,0,false,0,2),
  cue('level_up_fanfare','레벨 상승','ui','music','any','level_up',false,-9,30,800,2000,1,8,-5,false,0,1),
  cue('quest_complete_chime','의뢰 완료','ui','ui','any','quest_complete',false,-12,20,600,1500,1,7,-3,false,0,1),
  cue('loot_pickup','전리품 획득','ui','ui','any','loot_pickup',false,-15,10,250,200,3,5,0,false,0,3),
  cue('footstep_stone','돌바닥 발소리','environment','sfx','any','footstep',false,-20,5,60,280,2,3,0,true,12,4),
  cue('ui_click','메뉴 선택','ui','ui','any','ui_click',false,-18,5,60,80,2,4,0,false,0,2),
]);

export function validateCue(input) {
  const c = snapshot(input, CUE_KEYS);
  if (!c || Object.keys(c).length !== CUE_KEYS.length) return fail('shape');
  if (typeof c.id !== 'string' || !ID_RE.test(c.id)) return fail('id');
  if (typeof c.labelKo !== 'string' || !KO_RE.test(c.labelKo)) return fail('labelKo');
  if (!CATEGORIES.includes(c.category)) return fail('category');
  if (!CHANNELS.includes(c.channel)) return fail('channel');
  if (!ZONES.includes(c.zone)) return fail('zone');
  if (!TRIGGERS.includes(c.trigger)) return fail('trigger');
  if (typeof c.loop !== 'boolean' || typeof c.spatial !== 'boolean') return fail('flags');
  if (!fin(c.volumeDb, -40, 0)) return fail('volumeDb');
  if (!intIn(c.fadeInMs, 0, 10000) || !intIn(c.fadeOutMs, 0, 10000)) return fail('fade');
  if (!intIn(c.cooldownMs, 0, 60000)) return fail('cooldownMs');
  if (!intIn(c.maxVoices, 1, 8)) return fail('maxVoices');
  if (!intIn(c.priority, 1, 10)) return fail('priority');
  if (!fin(c.duckingDb, -12, 0)) return fail('duckingDb');
  if (!fin(c.maxDistanceM, 0, 100)) return fail('maxDistanceM');
  if (!intIn(c.variants, 1, 8)) return fail('variants');
  // Cross-field consistency (DOT-style counterexamples).
  if (c.loop && c.cooldownMs !== 0) return fail('loop_cooldown');
  if (c.loop && c.category !== 'environment') return fail('loop_category');
  if (!c.loop && c.cooldownMs < 50) return fail('oneshot_cooldown');
  if (c.spatial && c.maxDistanceM < 5) return fail('spatial_distance');
  if (!c.spatial && c.maxDistanceM !== 0) return fail('nonspatial_distance');
  if (c.category === 'boss' && (c.priority < 9 || c.duckingDb > -5)) return fail('boss_priority');
  if (c.trigger === 'boss_spawn' && c.category !== 'boss') return fail('boss_trigger');
  if (c.channel === 'ambient' && !c.loop) return fail('ambient_loop');
  return Object.freeze({ ok: true, cue: Object.freeze({ ...c }) });
}
function fail(reason) { return Object.freeze({ ok: false, reason }); }

export function validateCatalog(input = AUDIO_CUES) {
  const arr = snapArray(input);
  if (!arr || arr.length === 0 || arr.length > 128) return fail('catalog_shape');
  const ids = new Set(); const labels = new Set();
  for (const raw of arr) {
    const v = validateCue(raw);
    if (!v.ok) return v;
    if (ids.has(v.cue.id)) return fail('duplicate_id');
    if (labels.has(v.cue.labelKo)) return fail('duplicate_label');
    ids.add(v.cue.id); labels.add(v.cue.labelKo);
  }
  // Required Act 1 anchors must exist exactly once.
  for (const req of ['town_bell', 'rain_light', 'sword_swing', 'azgorath_roar']) {
    if (!ids.has(req)) return fail('missing_anchor');
  }
  return Object.freeze({ ok: true, count: arr.length });
}
export function getCue(id) {
  if (typeof id !== 'string') return null;
  return AUDIO_CUES.find((c) => c.id === id) ?? null;
}
export function listCues(filter = {}) {
  const f = snapshot(filter, ['category', 'zone', 'channel']);
  if (!f) return Object.freeze([]);
  if (f.category !== undefined && !CATEGORIES.includes(f.category)) return Object.freeze([]);
  if (f.zone !== undefined && !ZONES.includes(f.zone)) return Object.freeze([]);
  if (f.channel !== undefined && !CHANNELS.includes(f.channel)) return Object.freeze([]);
  return Object.freeze(AUDIO_CUES.filter((c) =>
    (f.category === undefined || c.category === f.category) &&
    (f.channel === undefined || c.channel === f.channel) &&
    (f.zone === undefined || c.zone === 'any' || c.zone === f.zone)));
}

export function planCue(input) {
  const p = snapshot(input, PLAN_KEYS);
  if (!p) return noPlay('shape');
  const cueDef = getCue(p.cueId);
  if (!cueDef) return noPlay('unknown_cue');
  if (p.zone !== undefined && !ZONES.includes(p.zone)) return noPlay('zone');
  if (p.trigger !== undefined && !TRIGGERS.includes(p.trigger)) return noPlay('trigger');
  if (p.zone !== undefined && cueDef.zone !== 'any' && cueDef.zone !== p.zone) return noPlay('zone_mismatch');
  if (p.trigger !== undefined && cueDef.trigger !== p.trigger) return noPlay('trigger_mismatch');
  if (!intIn(p.nowMs, 0, Number.MAX_SAFE_INTEGER)) return noPlay('nowMs');
  const last = p.lastPlayedMs === undefined ? null : p.lastPlayedMs;
  if (last !== null && (!intIn(last, 0, Number.MAX_SAFE_INTEGER) || last > p.nowMs)) return noPlay('lastPlayedMs');
  const active = p.activeVoices === undefined ? 0 : p.activeVoices;
  if (!intIn(active, 0, 64)) return noPlay('activeVoices');
  const master = p.masterVolume === undefined ? 1 : p.masterVolume;
  if (!fin(master, 0, 1)) return noPlay('masterVolume');
  const muted = p.muted === undefined ? false : p.muted;
  if (typeof muted !== 'boolean') return noPlay('muted');
  const dist = p.distanceM === undefined ? 0 : p.distanceM;
  if (!fin(dist, 0, 1000)) return noPlay('distanceM');
  const seed = p.variantSeed === undefined ? 0 : p.variantSeed;
  if (!intIn(seed, 0, Number.MAX_SAFE_INTEGER)) return noPlay('variantSeed');
  if (muted || master === 0) return noPlay('muted');
  if (active >= cueDef.maxVoices) return noPlay('voice_cap');
  if (last !== null && cueDef.cooldownMs > 0 && p.nowMs - last < cueDef.cooldownMs) {
    return Object.freeze({ ok: true, play: false, reason: 'cooldown', retryAfterMs: cueDef.cooldownMs - (p.nowMs - last), cueId: cueDef.id });
  }
  if (cueDef.spatial && dist > cueDef.maxDistanceM) return noPlay('out_of_range');
  const attenuation = cueDef.spatial ? 1 / (1 + dist / 10) : 1;
  const volume = Math.min(1, master * Math.pow(10, cueDef.volumeDb / 20) * attenuation);
  return Object.freeze({
    ok: true, play: true, reason: 'play', cueId: cueDef.id, channel: cueDef.channel,
    loop: cueDef.loop, volume, fadeInMs: cueDef.fadeInMs, fadeOutMs: cueDef.fadeOutMs,
    priority: cueDef.priority, duckingDb: cueDef.duckingDb,
    variantIndex: seed % cueDef.variants,
    verification: VERIFICATION_LEVELS.MODULE,
  });
}
function noPlay(reason) { return Object.freeze({ ok: false, play: false, reason }); }
