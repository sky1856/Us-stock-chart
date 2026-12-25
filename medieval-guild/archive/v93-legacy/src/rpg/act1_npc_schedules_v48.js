// CCC2 — 아르덴 성 재구축 마을 NPC 12명 낮/밤 자리·대화 트리거·여신 성소 순례 동선 데이터
// 순수 ES module. DOM/Math.random 없음. 숫자는 테스트 가설이며 본편 통합·실기기 검증을 대체하지 않는다.
// NPC id/이름/역할은 BBB2(act1_town_npcs_v48) 12명과 동일하게 맞췄다. 본편 연결 시 일정 정본은 한 곳으로 통일할 것.
export const VERIFICATION_LEVELS = Object.freeze({
  data: 'module-qa-only', integration: 'not-verified', device: 'not-verified',
});
export const ROLES = Object.freeze(['blacksmith', 'alchemist', 'merchant', 'guard', 'innkeeper', 'priest', 'guild_clerk', 'stablehand', 'herbalist', 'resident']);
// 마을 좌표(0~100 격자, 테스트 가설). 순례 동선 구간 거리 검증에 쓴다.
export const LOCATIONS = Object.freeze({
  forge: Object.freeze({ x: 25, y: 65 }), alchemy_lab: Object.freeze({ x: 72, y: 68 }),
  market: Object.freeze({ x: 62, y: 52 }), gate: Object.freeze({ x: 50, y: 95 }),
  wall: Object.freeze({ x: 50, y: 88 }), inn: Object.freeze({ x: 35, y: 42 }),
  chapel: Object.freeze({ x: 50, y: 25 }), goddess_shrine: Object.freeze({ x: 50, y: 12 }),
  guild_hall: Object.freeze({ x: 68, y: 38 }), stable: Object.freeze({ x: 20, y: 85 }),
  herb_garden: Object.freeze({ x: 82, y: 30 }), plaza: Object.freeze({ x: 50, y: 55 }),
  residence: Object.freeze({ x: 30, y: 25 }),
});
export const LOCATION_IDS = Object.freeze(Object.keys(LOCATIONS));
export const TIME_SLOTS = Object.freeze(['morning', 'day', 'evening', 'night']);
export const STAGES = Object.freeze(['arrival', 'wasteland', 'catacombs', 'finale']);
export const TRIGGERS = Object.freeze(['greet', 'shop', 'repair', 'brew', 'heal', 'rest', 'quest', 'mount', 'info', 'night_warning', 'pilgrimage']);
// 역할 → 허용 대화 트리거 (역할-트리거 불일치 거부). pilgrimage는 순례 참가자만 별도 허용.
export const ROLE_TRIGGERS = Object.freeze({
  blacksmith: Object.freeze(['greet', 'shop', 'repair', 'info']),
  alchemist: Object.freeze(['greet', 'shop', 'brew', 'info']),
  merchant: Object.freeze(['greet', 'shop', 'info']),
  guard: Object.freeze(['greet', 'info', 'night_warning']),
  innkeeper: Object.freeze(['greet', 'shop', 'rest', 'info']),
  priest: Object.freeze(['greet', 'heal', 'info']),
  guild_clerk: Object.freeze(['greet', 'quest', 'info']),
  stablehand: Object.freeze(['greet', 'mount', 'info']),
  herbalist: Object.freeze(['greet', 'shop', 'info']),
  resident: Object.freeze(['greet', 'info']),
});
export const PILGRIMAGE_WEEKDAY = 0; // 일요일 저녁 공동 순례
export const PILGRIMAGE_START_MIN = 17 * 60;
export const MAX_LEG_DIST = 45;
const ROLE_SET = new Set(ROLES), LOC_SET = new Set(LOCATION_IDS), SLOT_SET = new Set(TIME_SLOTS),
  STAGE_SET = new Set(STAGES), TRIG_SET = new Set(TRIGGERS);

const T = (trigger, priority, cooldownMin, stage = 'any') => Object.freeze({ trigger, priority, cooldownMin, stage });
// route: 순례 참가자만, 낮 자리에서 시작해 goddess_shrine에서 끝난다. 비참가자는 [].
const S = (id, nameKo, role, dayLocation, nightLocation, triggers, route) => Object.freeze({
  id, nameKo, role, dayLocation, nightLocation,
  triggers: Object.freeze(triggers), pilgrimageRoute: Object.freeze(route),
});
export const SCHEDULES = Object.freeze([
  S('npc_bram_blacksmith', '브람', 'blacksmith', 'forge', 'residence',
    [T('greet', 50, 30), T('repair', 90, 0), T('shop', 70, 0), T('info', 40, 60)], []),
  S('npc_mira_alchemist', '미라', 'alchemist', 'alchemy_lab', 'residence',
    [T('greet', 50, 30), T('brew', 90, 0), T('shop', 70, 0), T('info', 40, 60), T('pilgrimage', 60, 1440)], ['alchemy_lab', 'market', 'guild_hall', 'chapel', 'goddess_shrine']),
  S('npc_tomas_merchant', '토마스', 'merchant', 'market', 'residence',
    [T('greet', 50, 30), T('shop', 90, 0), T('info', 40, 60)], []),
  S('npc_sera_merchant', '세라', 'merchant', 'market', 'inn',
    [T('greet', 50, 30), T('shop', 90, 0), T('info', 60, 60), T('pilgrimage', 60, 1440)], ['market', 'guild_hall', 'herb_garden', 'chapel', 'goddess_shrine']),
  S('npc_garrick_guard', '개릭', 'guard', 'gate', 'wall',
    [T('greet', 50, 30), T('info', 70, 60), T('night_warning', 95, 30, 'catacombs')], []),
  S('npc_hilda_guard', '힐다', 'guard', 'wall', 'residence',
    [T('greet', 50, 30), T('info', 70, 60), T('night_warning', 95, 30, 'finale')], []),
  S('npc_rosa_innkeeper', '로사', 'innkeeper', 'inn', 'inn',
    [T('greet', 50, 30), T('rest', 90, 0), T('shop', 70, 0), T('info', 60, 60), T('pilgrimage', 60, 1440)], ['inn', 'plaza', 'chapel', 'goddess_shrine']),
  S('npc_anselm_priest', '안셀름', 'priest', 'chapel', 'chapel',
    [T('greet', 50, 30), T('heal', 90, 0), T('info', 60, 60), T('pilgrimage', 95, 1440)], ['chapel', 'goddess_shrine']),
  S('npc_lina_guild_clerk', '리나', 'guild_clerk', 'guild_hall', 'residence',
    [T('greet', 50, 30), T('quest', 95, 0), T('info', 60, 60), T('pilgrimage', 60, 1440)], ['guild_hall', 'chapel', 'goddess_shrine']),
  S('npc_piotr_stablehand', '표트르', 'stablehand', 'stable', 'stable',
    [T('greet', 50, 30), T('mount', 90, 0), T('info', 40, 60)], []),
  S('npc_yuna_herbalist', '유나', 'herbalist', 'herb_garden', 'residence',
    [T('greet', 50, 30), T('shop', 80, 0), T('info', 60, 60), T('pilgrimage', 60, 1440)], ['herb_garden', 'chapel', 'goddess_shrine']),
  S('npc_old_fen_resident', '펜 할아버지', 'resident', 'plaza', 'residence',
    [T('greet', 60, 30), T('info', 70, 60), T('pilgrimage', 60, 1440)], ['plaza', 'chapel', 'goddess_shrine']),
]);
export const NPC_IDS = Object.freeze(SCHEDULES.map(n => n.id));
const NPC_SET = new Set(NPC_IDS);

// ---- fail-closed descriptor snapshot (getter 미실행) ----
function isPlain(o) { if (!o || typeof o !== 'object' || Array.isArray(o)) return false; const p = Object.getPrototypeOf(o); return p === Object.prototype || p === null; }
function snap(v, seen = new Set()) {
  if (v === null || typeof v === 'string' || typeof v === 'boolean') return { ok: true, value: v };
  if (typeof v === 'number') return Number.isFinite(v) ? { ok: true, value: v } : { ok: false };
  if (Array.isArray(v)) {
    if (seen.has(v)) return { ok: false }; seen.add(v);
    if (Object.keys(v).length !== v.length) return { ok: false };
    const out = [];
    for (let i = 0; i < v.length; i++) { const d = Object.getOwnPropertyDescriptor(v, i); if (!d || !('value' in d)) return { ok: false }; const s = snap(d.value, seen); if (!s.ok) return { ok: false }; out.push(s.value); }
    seen.delete(v); return { ok: true, value: out };
  }
  if (isPlain(v)) {
    if (seen.has(v)) return { ok: false }; seen.add(v);
    const out = {};
    for (const k of Object.keys(v)) {
      if (k === '__proto__' || k === 'constructor' || k === 'prototype') return { ok: false };
      const d = Object.getOwnPropertyDescriptor(v, k); if (!d || !('value' in d)) return { ok: false };
      const s = snap(d.value, seen); if (!s.ok) return { ok: false }; out[k] = s.value;
    }
    seen.delete(v); return { ok: true, value: out };
  }
  return { ok: false };
}
const KO = /^[가-힣][가-힣 ]*$/;
const ID_RE = /^npc_[a-z][a-z0-9_]*$/;
const exactKeys = (o, keys) => { const ks = Object.keys(o); return ks.length === keys.length && keys.every(k => ks.includes(k)); };
const fail = (errors) => ({ ok: false, errors });
const dist = (a, b) => Math.hypot(LOCATIONS[a].x - LOCATIONS[b].x, LOCATIONS[a].y - LOCATIONS[b].y);
const legMinutes = (a, b) => Math.max(5, Math.ceil(dist(a, b) / 2));

export function slotForHour(hour) {
  if (!Number.isInteger(hour) || hour < 0 || hour > 23) return null;
  if (hour >= 5 && hour < 11) return 'morning';
  if (hour >= 11 && hour < 17) return 'day';
  if (hour >= 17 && hour < 22) return 'evening';
  return 'night';
}

export function validateSchedule(input) {
  const s = snap(input); if (!s.ok) return fail(['snapshot']);
  const n = s.value, e = [];
  if (!isPlain(n) || !exactKeys(n, ['id', 'nameKo', 'role', 'dayLocation', 'nightLocation', 'triggers', 'pilgrimageRoute'])) return fail(['keys']);
  if (typeof n.id !== 'string' || !ID_RE.test(n.id)) e.push('id');
  if (typeof n.nameKo !== 'string' || !KO.test(n.nameKo) || n.nameKo.length > 12) e.push('nameKo');
  if (!ROLE_SET.has(n.role)) e.push('role');
  if (!LOC_SET.has(n.dayLocation)) e.push('dayLocation');
  if (!LOC_SET.has(n.nightLocation)) e.push('nightLocation');
  const route = n.pilgrimageRoute;
  const participates = Array.isArray(route) && route.length > 0;
  if (!Array.isArray(route) || route.length > 6) e.push('route-length');
  else if (participates) {
    if (route.length < 2) e.push('route-short');
    if (route[0] !== n.dayLocation) e.push('route-start-day');
    if (route[route.length - 1] !== 'goddess_shrine') e.push('route-end-shrine');
    if (new Set(route).size !== route.length) e.push('route-dup');
    for (let i = 0; i < route.length; i++) {
      if (!LOC_SET.has(route[i])) { e.push('route-location'); break; }
      if (i > 0 && LOC_SET.has(route[i - 1]) && dist(route[i - 1], route[i]) > MAX_LEG_DIST) e.push('route-leg-too-long');
    }
  }
  if (!Array.isArray(n.triggers) || n.triggers.length < 2 || n.triggers.length > 6) e.push('triggers-length');
  else {
    const seen = new Set();
    for (const t of n.triggers) {
      if (!isPlain(t) || !exactKeys(t, ['trigger', 'priority', 'cooldownMin', 'stage'])) { e.push('trigger-keys'); continue; }
      if (!TRIG_SET.has(t.trigger) || seen.has(t.trigger)) e.push('trigger');
      seen.add(t.trigger);
      if (TRIG_SET.has(t.trigger) && ROLE_SET.has(n.role)) {
        if (t.trigger === 'pilgrimage') { if (!participates) e.push('pilgrimage-trigger-nonparticipant'); }
        else if (!ROLE_TRIGGERS[n.role].includes(t.trigger)) e.push('trigger-role-mismatch');
      }
      if (!Number.isInteger(t.priority) || t.priority < 1 || t.priority > 100) e.push('trigger-priority');
      if (!Number.isInteger(t.cooldownMin) || t.cooldownMin < 0 || t.cooldownMin > 1440) e.push('trigger-cooldown');
      if (t.stage !== 'any' && !STAGE_SET.has(t.stage)) e.push('trigger-stage');
    }
    if (!seen.has('greet')) e.push('trigger-greet-missing');
    if (participates && !seen.has('pilgrimage')) e.push('pilgrimage-trigger-missing');
  }
  return e.length ? fail(e) : { ok: true };
}

export function validateCatalog(input = SCHEDULES) {
  const s = snap(input); if (!s.ok || !Array.isArray(s.value)) return fail(['snapshot']);
  const list = s.value, e = [];
  if (list.length !== 12) e.push('count-12');
  const ids = new Set(), names = new Set();
  let participants = 0;
  for (const n of list) {
    const v = validateSchedule(n); if (!v.ok) e.push(...v.errors);
    if (isPlain(n)) {
      if (ids.has(n.id)) e.push('dup-id'); ids.add(n.id);
      if (names.has(n.nameKo)) e.push('dup-name'); names.add(n.nameKo);
      if (Array.isArray(n.pilgrimageRoute) && n.pilgrimageRoute.length) participants++;
    }
  }
  if (!list.some(n => isPlain(n) && n.role === 'priest' && Array.isArray(n.pilgrimageRoute) && n.pilgrimageRoute.length)) e.push('priest-pilgrimage-missing');
  if (participants < 3) e.push('participants-too-few');
  return e.length ? fail(e) : { ok: true, count: list.length, participants };
}

export function getSchedule(id) { return typeof id === 'string' && NPC_SET.has(id) ? SCHEDULES.find(n => n.id === id) : null; }
export function listSchedules(filter = {}) {
  const s = snap(filter); if (!s.ok || !isPlain(s.value)) return null;
  const f = s.value;
  if (!Object.keys(f).every(k => k === 'role' || k === 'pilgrim')) return null;
  if (f.role !== undefined && !ROLE_SET.has(f.role)) return null;
  if (f.pilgrim !== undefined && typeof f.pilgrim !== 'boolean') return null;
  return SCHEDULES.filter(n => (f.role === undefined || n.role === f.role)
    && (f.pilgrim === undefined || (n.pilgrimageRoute.length > 0) === f.pilgrim));
}

function pilgrimageLegs(npc) {
  const legs = []; let total = 0;
  for (let i = 1; i < npc.pilgrimageRoute.length; i++) {
    const from = npc.pilgrimageRoute[i - 1], to = npc.pilgrimageRoute[i];
    const minutes = legMinutes(from, to);
    legs.push({ from, to, minutes, startMin: PILGRIMAGE_START_MIN + total });
    total += minutes;
  }
  return { legs, totalMinutes: total };
}

// 순례 계획: 참가자·요일·시각으로 현재 구간 판정. 비참가자/다른 요일은 active:false.
export function planPilgrimage(input) {
  const s = snap(input); if (!s.ok || !isPlain(s.value)) return fail(['snapshot']);
  const v = s.value;
  if (!exactKeys(v, ['npcId', 'weekday', 'hour', 'minute'])) return fail(['keys']);
  const npc = getSchedule(v.npcId); if (!npc) return fail(['npc-unregistered']);
  if (!Number.isInteger(v.weekday) || v.weekday < 0 || v.weekday > 6) return fail(['weekday']);
  if (!Number.isInteger(v.hour) || v.hour < 0 || v.hour > 23) return fail(['hour']);
  if (!Number.isInteger(v.minute) || v.minute < 0 || v.minute > 59) return fail(['minute']);
  const base = { ok: true, npcId: v.npcId, weekday: PILGRIMAGE_WEEKDAY, startMin: PILGRIMAGE_START_MIN, verification: VERIFICATION_LEVELS };
  if (!npc.pilgrimageRoute.length) return { ...base, active: false, reason: 'non-participant', route: [], legs: [], totalMinutes: 0 };
  const { legs, totalMinutes } = pilgrimageLegs(npc);
  const now = v.hour * 60 + v.minute;
  if (v.weekday !== PILGRIMAGE_WEEKDAY) return { ...base, active: false, reason: 'not-pilgrimage-day', route: [...npc.pilgrimageRoute], legs, totalMinutes };
  if (now < PILGRIMAGE_START_MIN) return { ...base, active: false, reason: 'before-start', route: [...npc.pilgrimageRoute], legs, totalMinutes };
  if (now >= PILGRIMAGE_START_MIN + totalMinutes) return { ...base, active: false, reason: 'arrived', location: 'goddess_shrine', route: [...npc.pilgrimageRoute], legs, totalMinutes };
  const leg = legs.find(l => now >= l.startMin && now < l.startMin + l.minutes);
  return { ...base, active: true, leg: { from: leg.from, to: leg.to }, legProgressMin: now - leg.startMin,
    route: [...npc.pilgrimageRoute], legs, totalMinutes };
}

// 시각별 자리: 낮(아침~저녁)=dayLocation 가용, 밤=nightLocation 비가용, 순례 중이면 동선 구간.
export function planAt(input) {
  const s = snap(input); if (!s.ok || !isPlain(s.value)) return fail(['snapshot']);
  const v = s.value;
  if (!exactKeys(v, ['npcId', 'weekday', 'hour', 'minute'])) return fail(['keys']);
  const npc = getSchedule(v.npcId); if (!npc) return fail(['npc-unregistered']);
  const slot = slotForHour(v.hour);
  if (!slot || !Number.isInteger(v.weekday) || v.weekday < 0 || v.weekday > 6
    || !Number.isInteger(v.minute) || v.minute < 0 || v.minute > 59) return fail(['time']);
  const pil = planPilgrimage(v);
  if (pil.active) return { ok: true, npcId: v.npcId, slot, activity: 'pilgrimage', available: false,
    location: pil.leg.from, headingTo: pil.leg.to, verification: VERIFICATION_LEVELS };
  if (pil.reason === 'arrived' && slot === 'evening') return { ok: true, npcId: v.npcId, slot, activity: 'shrine-prayer',
    available: true, location: 'goddess_shrine', verification: VERIFICATION_LEVELS };
  if (slot === 'night') return { ok: true, npcId: v.npcId, slot, activity: 'rest', available: false,
    location: npc.nightLocation, verification: VERIFICATION_LEVELS };
  return { ok: true, npcId: v.npcId, slot, activity: 'work', available: true,
    location: npc.dayLocation, verification: VERIFICATION_LEVELS };
}

// 대화 트리거 계획: 가용 시각·진행 단계에 맞는 트리거를 우선순위순으로. 순례 중엔 pilgrimage만.
export function planDialogue(input) {
  const s = snap(input); if (!s.ok || !isPlain(s.value)) return fail(['snapshot']);
  const v = s.value;
  if (!exactKeys(v, ['npcId', 'weekday', 'hour', 'minute', 'stage'])) return fail(['keys']);
  const npc = getSchedule(v.npcId); if (!npc) return fail(['npc-unregistered']);
  if (!STAGE_SET.has(v.stage)) return fail(['stage-unregistered']);
  const at = planAt({ npcId: v.npcId, weekday: v.weekday, hour: v.hour, minute: v.minute });
  if (!at.ok) return at;
  let triggers = npc.triggers.filter(t => t.stage === 'any' || t.stage === v.stage);
  if (at.activity === 'pilgrimage') triggers = triggers.filter(t => t.trigger === 'pilgrimage');
  else if (!at.available) triggers = [];
  else triggers = triggers.filter(t => t.trigger !== 'pilgrimage' || at.activity === 'shrine-prayer');
  const sorted = [...triggers].sort((a, b) => b.priority - a.priority || a.trigger.localeCompare(b.trigger))
    .map(t => ({ trigger: t.trigger, priority: t.priority, cooldownMin: t.cooldownMin }));
  return { ok: true, npcId: v.npcId, slot: at.slot, activity: at.activity, location: at.location,
    available: at.available, triggers: sorted, verification: VERIFICATION_LEVELS };
}

// 마을 전체 배치: 12명 자리와 장소별 인원. 순례 구간 중인 NPC는 출발 장소로 센다.
export function planTownAt(input) {
  const s = snap(input); if (!s.ok || !isPlain(s.value)) return fail(['snapshot']);
  const v = s.value;
  if (!exactKeys(v, ['weekday', 'hour', 'minute'])) return fail(['keys']);
  if (!slotForHour(v.hour) || !Number.isInteger(v.weekday) || v.weekday < 0 || v.weekday > 6
    || !Number.isInteger(v.minute) || v.minute < 0 || v.minute > 59) return fail(['time']);
  const placements = SCHEDULES.map(n => {
    const at = planAt({ npcId: n.id, weekday: v.weekday, hour: v.hour, minute: v.minute });
    return { npcId: n.id, location: at.location, activity: at.activity, available: at.available };
  });
  const byLocation = {};
  for (const p of placements) byLocation[p.location] = (byLocation[p.location] || 0) + 1;
  return { ok: true, slot: slotForHour(v.hour), placements, byLocation, verification: VERIFICATION_LEVELS };
}
