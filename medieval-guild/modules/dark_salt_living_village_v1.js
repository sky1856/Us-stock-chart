// dark_salt_living_village_v1 — 경량 살아있는 마을 AI (순수 로직, import 0)
// NPC 성격·직업별 일과, 관계, 소문 전파, 날씨·사건·평판 반응, 대사 말풍선.
// 호스트가 intent를 실행한다. verified/applied=false — 본편 배선·실기기 미검증.
export const MODULE_ID = 'dark_salt_living_village_v1';
export const MODULE_VERSION = '1.0.0';
export const BLOCK_META = Object.freeze({ id: MODULE_ID, version: MODULE_VERSION, kind: 'lifecycle', deps: Object.freeze([]) });
export const PERF_BUDGET = Object.freeze({ maxNpcs: 256, maxThinkPerTick: 16, maxRumors: 64, maxRelations: 4096, maxLineChars: 40, moduleBytesCap: 65536 });

const JOBS = Object.freeze({
  blacksmith: { work: 'forge', label: '대장장이' }, innkeeper: { work: 'inn', label: '여관주인' },
  farmer: { work: 'field', label: '농부' }, guard: { work: 'gate', label: '경비병' },
  merchant: { work: 'market', label: '상인' }, priest: { work: 'shrine', label: '사제' },
  baker: { work: 'bakery', label: '빵집주인' }, hunter: { work: 'forest_edge', label: '사냥꾼' },
  elder: { work: 'square', label: '촌장' }, child: { work: 'square', label: '아이' },
});
const WEATHERS = new Set(['clear', 'rain', 'snow', 'storm', 'fog']);
const EVENTS = new Set(['none', 'festival', 'market_day', 'monster_near', 'fire']);
const RUMOR_TOPICS = new Set(['hero', 'villain', 'monster', 'treasure', 'price', 'weather', 'missing', 'feast']);
const ID_RE = /^[A-Za-z0-9_-]{1,48}$/;
const fail = (reason) => Object.freeze({ ok: false, reason, verified: false, applied: false });
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
function isPlain(v) {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return false;
  try { const p = Object.getPrototypeOf(v); return p === Object.prototype || p === null; } catch { return false; }
}
function safeKeys(v, allowed) {
  try {
    for (const k of Object.keys(v)) {
      if (!allowed.has(k)) return false;
      const d = Object.getOwnPropertyDescriptor(v, k);
      if (!d || !('value' in d)) return false; // getter 거부 (TOCTOU)
    }
    return true;
  } catch { return false; }
}
function hashStr(s) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
const TRAITS = ['sociability', 'diligence', 'gossip', 'temper', 'kindness'];

// 대사 풀: 짧은 한국어 한마디. 맥락 키별.
const LINES = Object.freeze({
  job: Object.freeze({
    blacksmith: ['쇠는 거짓말을 안 해.', '오늘 칼날이 잘 서는군.', '화로가 뜨거워야 일이 되지.'],
    innkeeper: ['빈 방 있어요, 들어와요.', '오늘 스튜가 기가 막혀요.', '소식은 여관에서 다 모이지.'],
    farmer: ['올해 작황이 좋아야 할 텐데.', '흙냄새가 제일 정직해.', '비가 와야 밭이 살아.'],
    guard: ['성문은 내가 지킨다.', '수상한 놈 없나 살펴야지.', '밤 순찰은 졸음과의 싸움.'],
    merchant: ['좋은 물건 들어왔어요!', '값은 깎아도 정은 못 깎아요.', '먼 길 다녀온 보람이 있네.'],
    priest: ['등불이 꺼지지 않기를.', '마음이 무거우면 기도해요.', '죽은 자를 잊지 맙시다.'],
    baker: ['갓 구운 빵 냄새 맡아봐요.', '밀가루 값이 또 올랐어.', '아이들이 제일 먼저 달려와요.'],
    hunter: ['숲이 조용하면 더 무서워.', '발자국이 새로 났더군.', '활시위는 늘 팽팽하게.'],
    elder: ['마을은 사람이 지키는 거야.', '젊은 것들이 고생이 많아.', '옛날엔 이 길이 번화했지.'],
    child: ['숨바꼭질 할 사람!', '개랑 놀고 싶다!', '저기 등불 반짝여!'],
  }),
  time: Object.freeze({
    morning: ['아침 공기가 차갑네.', '오늘도 살아남아 보자.'],
    day: ['해가 중천이네.', '일하기 좋은 날이야.'],
    evening: ['저녁노을이 붉구나.', '곧 등불 켤 시간이야.'],
    night: ['밤길 조심해요.', '별이 유난히 밝네.'],
  }),
  weather: Object.freeze({
    rain: ['비 오면 지붕부터 새지.', '우산도 없이 어쩌나.'],
    snow: ['눈길은 미끄러워요.', '장작을 더 쌓아야겠어.'],
    storm: ['폭풍엔 집이 최고야.', '간판 떨어지겠다!'],
    fog: ['안개 속에선 길 잃기 쉬워.', '앞이 안 보이네.'],
    clear: ['날씨 한번 좋네.', '하늘이 맑아 기분이 좋아.'],
  }),
  rumor: Object.freeze({
    hero: ['그 용사가 마을을 구했대!', '등불의 용사 얘기 들었어?'],
    villain: ['그 사람 조심하래…', '악명이 자자하더군.'],
    monster: ['숲에 괴물이 나타났대!', '밤엔 나가지 마.'],
    treasure: ['보물이 묻혀 있다던데?', '누가 금화를 주웠대!'],
    price: ['물가가 또 올랐대.', '소금값이 금값이야.'],
    weather: ['큰비가 온다던데.', '올해 겨울이 길대.'],
    missing: ['사람이 사라졌대…', '찾는 사람이 있다더군.'],
    feast: ['잔치가 열린대!', '고기 굽는 냄새 나겠다.'],
  }),
  reputation: Object.freeze({
    loved: ['용사님, 여기 앉으세요!', '덕분에 마을이 살아요.'],
    liked: ['반가워요, 또 오셨네요.', '좋은 소문 많이 들었어요.'],
    neutral: ['무슨 일로 오셨소?', '처음 보는 얼굴이네.'],
    disliked: ['…용건만 말하시오.', '여긴 왜 또 왔소.'],
    feared: ['제발, 해치지 마세요…', '저, 저리 가세요!'],
  }),
  affinity: Object.freeze({
    close: ['자네 오면 마음이 놓여.', '오늘은 내가 한턱낼게.'],
    friend: ['요즘 어떻게 지내?', '얼굴 보니 반갑네.'],
    stranger: ['실례합니다.', '…누구시오?'],
    grudge: ['자네 얼굴 보기 싫어.', '그때 일, 안 잊었다.'],
  }),
  event: Object.freeze({
    festival: ['축제다, 축제!', '오늘은 춤추는 날이야.'],
    market_day: ['장날엔 사람 구경이 최고지.', '싸게 팔아요, 싸게!'],
    monster_near: ['괴물이 가까이 왔대!', '문단속 단단히 해!'],
    fire: ['불이야! 물 가져와!', '연기가 치솟는다!'],
  }),
});

export function createLivingVillage(opts = {}) {
  if (!isPlain(opts) || !safeKeys(opts, new Set(['seed', 'maxThinkPerTick']))) return fail('BAD_OPTS');
  const seed = Number.isSafeInteger(opts.seed) ? opts.seed : 1;
  const maxThink = clamp(Number.isSafeInteger(opts.maxThinkPerTick) ? opts.maxThinkPerTick : PERF_BUDGET.maxThinkPerTick, 1, 64);
  let disposed = false, revision = 0, lastTick = -1;
  const npcs = new Map();       // id -> npc
  const relations = new Map();  // "a|b" sorted -> affinity
  const rumors = new Map();     // id -> {id,topic,valence,strength,knownBy:Set,canonical}
  const relKey = (a, b) => (a < b ? a + '|' + b : b + '|' + a);
  const affinityOf = (a, b) => relations.get(relKey(a, b)) || 0;

  function addNpc(input) {
    if (disposed) return fail('DISPOSED');
    if (!isPlain(input) || !safeKeys(input, new Set(['id', 'job', 'traits', 'home']))) return fail('BAD_NPC');
    const { id, job } = input;
    if (typeof id !== 'string' || !ID_RE.test(id) || id === '__proto__' || id === 'constructor') return fail('BAD_ID');
    if (npcs.has(id)) return fail('DUPLICATE_ID');
    if (npcs.size >= PERF_BUDGET.maxNpcs) return fail('NPC_CAP');
    if (!Object.prototype.hasOwnProperty.call(JOBS, job)) return fail('BAD_JOB');
    const traits = {};
    const t = input.traits === undefined ? {} : input.traits;
    if (!isPlain(t) || !safeKeys(t, new Set(TRAITS))) return fail('BAD_TRAITS');
    for (const k of TRAITS) {
      const v = t[k] === undefined ? (hashStr(id + k + seed) % 4) : t[k];
      if (!Number.isSafeInteger(v) || v < 0 || v > 3) return fail('BAD_TRAIT_VALUE');
      traits[k] = v;
    }
    const home = input.home === undefined ? 'home_' + id : input.home;
    if (typeof home !== 'string' || !ID_RE.test(home)) return fail('BAD_HOME');
    npcs.set(id, { id, job, traits, home, location: home, lastLineId: null, lineCooldownUntil: -1, mood: 0 });
    revision++;
    return Object.freeze({ ok: true, id, job, verified: false, applied: false });
  }

  function injectRumor(input) {
    if (disposed) return fail('DISPOSED');
    if (!isPlain(input) || !safeKeys(input, new Set(['id', 'topic', 'valence', 'strength', 'sourceId']))) return fail('BAD_RUMOR');
    const { id, topic, valence, strength, sourceId } = input;
    if (typeof id !== 'string' || !ID_RE.test(id)) return fail('BAD_RUMOR_ID');
    if (!RUMOR_TOPICS.has(topic)) return fail('BAD_TOPIC');
    if (!Number.isFinite(valence) || valence < -1 || valence > 1) return fail('BAD_VALENCE');
    if (!Number.isFinite(strength) || strength <= 0 || strength > 1) return fail('BAD_STRENGTH');
    if (!npcs.has(sourceId)) return fail('UNKNOWN_SOURCE');
    const canonical = [id, topic, valence, strength, sourceId].join('|');
    const prev = rumors.get(id);
    if (prev) return prev.canonical === canonical
      ? Object.freeze({ ok: true, replayed: true, verified: false, applied: false })
      : fail('RUMOR_ID_CONFLICT');
    if (rumors.size >= PERF_BUDGET.maxRumors) return fail('RUMOR_CAP');
    rumors.set(id, { id, topic, valence, strength, knownBy: new Set([sourceId]), canonical });
    revision++;
    return Object.freeze({ ok: true, replayed: false, verified: false, applied: false });
  }

  function phaseOf(hour) { return hour < 5 ? 'night' : hour < 9 ? 'morning' : hour < 17 ? 'day' : hour < 21 ? 'evening' : 'night'; }
  function repTier(rep) { return rep >= 60 ? 'loved' : rep >= 20 ? 'liked' : rep > -20 ? 'neutral' : rep > -60 ? 'disliked' : 'feared'; }
  function affTier(a) { return a >= 50 ? 'close' : a >= 15 ? 'friend' : a > -15 ? 'stranger' : 'grudge'; }

  function pickLine(npc, ctx, tick) {
    if (tick < npc.lineCooldownUntil) return null;
    const pools = [];
    const known = [...rumors.values()].filter((r) => r.knownBy.has(npc.id) && r.strength > 0.15);
    if (ctx.event !== 'none' && LINES.event[ctx.event]) pools.push(['event', LINES.event[ctx.event]]);
    if (known.length && npc.traits.gossip >= 1) pools.push(['rumor', LINES.rumor[known[hashStr(npc.id + tick) % known.length].topic]]);
    if (ctx.playerNear) {
      pools.push(['reputation', LINES.reputation[repTier(ctx.reputation)]]);
      if (ctx.talkTargetId && npcs.has(ctx.talkTargetId)) pools.push(['affinity', LINES.affinity[affTier(affinityOf(npc.id, ctx.talkTargetId))]]);
    }
    pools.push(['job', LINES.job[npc.job]], ['weather', LINES.weather[ctx.weather]], ['time', LINES.time[phaseOf(ctx.hour)]]);
    const [kind, pool] = pools[hashStr(npc.id + ':' + tick + ':' + seed) % pools.length];
    let idx = hashStr(npc.id + kind + tick) % pool.length;
    let lineId = kind + ':' + pool[idx];
    if (lineId === npc.lastLineId && pool.length > 1) { idx = (idx + 1) % pool.length; lineId = kind + ':' + pool[idx]; }
    const text = pool[idx].slice(0, PERF_BUDGET.maxLineChars);
    npc.lastLineId = lineId;
    npc.lineCooldownUntil = tick + 30 + (3 - npc.traits.sociability) * 20; // 수다쟁이는 자주, 과묵하면 드물게
    return Object.freeze({ kind, text });
  }

  function decide(npc, ctx, tick) {
    const phase = phaseOf(ctx.hour);
    const badWeather = ctx.weather === 'storm' || ctx.weather === 'rain' || ctx.weather === 'snow';
    let action, location;
    if (ctx.event === 'fire') { action = npc.traits.diligence >= 2 ? 'help_fire' : 'flee'; location = action === 'help_fire' ? 'square' : npc.home; }
    else if (ctx.event === 'monster_near' && npc.job !== 'guard') { action = 'shelter'; location = npc.home; }
    else if (ctx.event === 'festival' && phase !== 'night') { action = 'gather'; location = 'square'; }
    else if (phase === 'night') { action = npc.job === 'guard' ? 'patrol' : 'sleep'; location = npc.job === 'guard' ? 'gate' : npc.home; }
    else if (phase === 'morning' || phase === 'day') {
      const outdoor = ['farmer', 'hunter', 'guard'].includes(npc.job);
      if (badWeather && outdoor && npc.traits.diligence < 3) { action = 'shelter'; location = npc.home; }
      else if (ctx.event === 'market_day' && phase === 'day' && npc.traits.sociability >= 2) { action = 'social'; location = 'market'; }
      else { action = 'work'; location = JOBS[npc.job].work; }
    } else { // evening
      if (npc.traits.sociability >= 2 && !badWeather) { action = 'social'; location = npc.job === 'child' ? 'square' : 'inn'; }
      else { action = 'home'; location = npc.home; }
    }
    if (ctx.playerNear && ctx.reputation <= -60 && npc.job !== 'guard') { action = 'avoid_player'; location = npc.home; }
    else if (ctx.playerNear && ctx.reputation >= 60 && npc.traits.kindness >= 2 && phase !== 'night') { action = 'approach_player'; location = ctx.playerLocation || location; }
    npc.location = location; npc.action = action;
    npc.mood = clamp(npc.mood + (ctx.event === 'festival' ? 5 : ctx.event === 'monster_near' ? -8 : badWeather ? -1 : 0), -100, 100);
    const dialogue = pickLine(npc, ctx, tick);
    return Object.freeze({ npcId: npc.id, action, location, mood: npc.mood, dialogue });
  }

  function tick(input) {
    if (disposed) return fail('DISPOSED');
    if (!isPlain(input) || !safeKeys(input, new Set(['tick', 'hour', 'weather', 'event', 'reputation', 'playerLocation', 'playerNearIds', 'talkTargetId']))) return fail('BAD_TICK');
    const t = input.tick;
    if (!Number.isSafeInteger(t) || t < 0) return fail('BAD_TICK_ID');
    if (t < lastTick) return fail('TICK_REGRESSION');
    const hour = input.hour === undefined ? 12 : input.hour;
    if (!Number.isFinite(hour) || hour < 0 || hour >= 24) return fail('BAD_HOUR');
    const weather = input.weather === undefined ? 'clear' : input.weather;
    if (!WEATHERS.has(weather)) return fail('BAD_WEATHER');
    const event = input.event === undefined ? 'none' : input.event;
    if (!EVENTS.has(event)) return fail('BAD_EVENT');
    const reputation = input.reputation === undefined ? 0 : input.reputation;
    if (!Number.isFinite(reputation) || reputation < -100 || reputation > 100) return fail('BAD_REPUTATION');
    const near = new Set();
    if (input.playerNearIds !== undefined) {
      if (!Array.isArray(input.playerNearIds) || input.playerNearIds.length > PERF_BUDGET.maxNpcs) return fail('BAD_NEAR');
      for (const id of input.playerNearIds) { if (typeof id !== 'string' || !npcs.has(id)) return fail('BAD_NEAR_ID'); near.add(id); }
    }
    lastTick = t;
    // 거리 기반 think: 플레이어 근처는 매 틱, 먼 NPC는 해시 stagger로 드물게. 틱 예산 상한.
    const all = [...npcs.values()];
    const due = all.filter((n) => near.has(n.id) || ((hashStr(n.id + seed) + t) % 4 === 0));
    due.sort((a, b) => (near.has(b.id) - near.has(a.id)) || (hashStr(a.id) - hashStr(b.id)));
    const thinking = due.slice(0, maxThink);
    const intents = thinking.map((n) => decide(n, {
      hour, weather, event, reputation,
      playerNear: near.has(n.id), playerLocation: input.playerLocation, talkTargetId: input.talkTargetId,
    }, t));
    // 관계: 같은 장소 social/gather NPC끼리 친분 변화 (성격 궁합 결정적)
    const byLoc = new Map();
    const thinkingIds = new Set(thinking.map((n) => n.id));
    for (const n of all) {
      if (n.action !== 'social' && n.action !== 'gather') continue;
      if (!byLoc.has(n.location)) byLoc.set(n.location, []);
      byLoc.get(n.location).push(n.id);
    }
    for (const ids of byLoc.values()) {
      for (let i = 0; i < ids.length; i++) for (let j = i + 1; j < ids.length; j++) {
        if (!thinkingIds.has(ids[i]) && !thinkingIds.has(ids[j])) continue;
        if (relations.size >= PERF_BUDGET.maxRelations && !relations.has(relKey(ids[i], ids[j]))) continue;
        const a = npcs.get(ids[i]), b = npcs.get(ids[j]);
        const delta = (a.traits.kindness + b.traits.kindness >= 4 ? 2 : 1) - (a.traits.temper + b.traits.temper >= 5 ? 3 : 0);
        relations.set(relKey(ids[i], ids[j]), clamp(affinityOf(ids[i], ids[j]) + delta, -100, 100));
      }
    }
    // 소문 전파: 같은 장소, gossip 성향이 전파 확률(결정적 해시), 강도 감쇠
    const locOf = new Map(all.map((n) => [n.id, n.location]));
    for (const r of rumors.values()) {
      const knowers = [...r.knownBy];
      for (const kid of knowers) {
        for (const n of all) {
          if (r.knownBy.has(n.id) || locOf.get(n.id) !== locOf.get(kid)) continue;
          const teller = npcs.get(kid);
          if (teller.traits.gossip === 0) continue;
          if ((hashStr(r.id + kid + n.id + t) % 4) < teller.traits.gossip) r.knownBy.add(n.id);
        }
      }
      r.strength = Math.max(0, r.strength - 0.01);
    }
    revision++;
    return Object.freeze({
      ok: true, tick: t, intents: Object.freeze(intents),
      deferred: due.length - thinking.length, npcCount: npcs.size,
      rumorSpread: Object.freeze([...rumors.values()].map((r) => Object.freeze({ id: r.id, topic: r.topic, known: r.knownBy.size, strength: +r.strength.toFixed(3) }))),
      verified: false, applied: false,
    });
  }

  function serialize() {
    if (disposed) return fail('DISPOSED');
    return Object.freeze({
      ok: true, version: MODULE_VERSION, revision, lastTick,
      npcs: [...npcs.values()].map((n) => ({ id: n.id, job: n.job, traits: { ...n.traits }, home: n.home, location: n.location, mood: n.mood, lastLineId: n.lastLineId, lineCooldownUntil: n.lineCooldownUntil })),
      relations: [...relations.entries()], rumors: [...rumors.values()].map((r) => ({ id: r.id, topic: r.topic, valence: r.valence, strength: r.strength, knownBy: [...r.knownBy], canonical: r.canonical })),
      verified: false, applied: false,
    });
  }

  function restore(snap) {
    if (disposed) return fail('DISPOSED');
    // 원자 복원: 전부 검증한 뒤에만 교체. 실패 시 상태 완전 동일.
    if (!isPlain(snap) || snap.version !== MODULE_VERSION) return fail('BAD_SNAPSHOT');
    if (!Number.isSafeInteger(snap.revision) || snap.revision < revision) return fail('STALE_REVISION');
    if (!Array.isArray(snap.npcs) || snap.npcs.length > PERF_BUDGET.maxNpcs) return fail('BAD_SNAPSHOT_NPCS');
    if (!Array.isArray(snap.relations) || snap.relations.length > PERF_BUDGET.maxRelations) return fail('BAD_SNAPSHOT_RELATIONS');
    if (!Array.isArray(snap.rumors) || snap.rumors.length > PERF_BUDGET.maxRumors) return fail('BAD_SNAPSHOT_RUMORS');
    const newNpcs = new Map();
    for (const n of snap.npcs) {
      if (!isPlain(n) || typeof n.id !== 'string' || !ID_RE.test(n.id) || newNpcs.has(n.id)) return fail('BAD_SNAPSHOT_NPC');
      if (!Object.prototype.hasOwnProperty.call(JOBS, n.job)) return fail('BAD_SNAPSHOT_JOB');
      if (!isPlain(n.traits)) return fail('BAD_SNAPSHOT_TRAITS');
      for (const k of TRAITS) if (!Number.isSafeInteger(n.traits[k]) || n.traits[k] < 0 || n.traits[k] > 3) return fail('BAD_SNAPSHOT_TRAIT');
      newNpcs.set(n.id, { id: n.id, job: n.job, traits: { ...n.traits }, home: n.home, location: n.location, mood: clamp(+n.mood || 0, -100, 100), lastLineId: n.lastLineId ?? null, lineCooldownUntil: Number.isSafeInteger(n.lineCooldownUntil) ? n.lineCooldownUntil : -1 });
    }
    const newRelations = new Map();
    for (const e of snap.relations) {
      if (!Array.isArray(e) || e.length !== 2 || typeof e[0] !== 'string' || !Number.isFinite(e[1])) return fail('BAD_SNAPSHOT_RELATION');
      const [a, b] = e[0].split('|');
      if (!newNpcs.has(a) || !newNpcs.has(b) || a === b) return fail('BAD_SNAPSHOT_RELATION_ID');
      newRelations.set(relKey(a, b), clamp(e[1], -100, 100));
    }
    const newRumors = new Map();
    for (const r of snap.rumors) {
      if (!isPlain(r) || typeof r.id !== 'string' || !RUMOR_TOPICS.has(r.topic) || !Array.isArray(r.knownBy)) return fail('BAD_SNAPSHOT_RUMOR');
      for (const id of r.knownBy) if (!newNpcs.has(id)) return fail('BAD_SNAPSHOT_RUMOR_KNOWER');
      newRumors.set(r.id, { id: r.id, topic: r.topic, valence: clamp(+r.valence || 0, -1, 1), strength: clamp(+r.strength || 0, 0, 1), knownBy: new Set(r.knownBy), canonical: String(r.canonical || '') });
    }
    npcs.clear(); for (const [k, v] of newNpcs) npcs.set(k, v);
    relations.clear(); for (const [k, v] of newRelations) relations.set(k, v);
    rumors.clear(); for (const [k, v] of newRumors) rumors.set(k, v);
    revision = snap.revision + 1;
    lastTick = Number.isSafeInteger(snap.lastTick) ? Math.max(lastTick, snap.lastTick) : lastTick;
    return Object.freeze({ ok: true, revision, verified: false, applied: false });
  }

  return Object.freeze({
    addNpc, injectRumor, tick, serialize, restore,
    affinityOf: (a, b) => (npcs.has(a) && npcs.has(b) ? affinityOf(a, b) : null),
    dispose() { if (disposed) return Object.freeze({ ok: true, already: true }); disposed = true; npcs.clear(); relations.clear(); rumors.clear(); return Object.freeze({ ok: true }); },
    get size() { return npcs.size; },
  });
}
