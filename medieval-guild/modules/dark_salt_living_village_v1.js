// dark_salt_living_village_v1 — 경량 살아있는 마을 AI (순수 로직, import 0)
// NPC 성격·직업별 일과, 관계, 소문 전파, 날씨·사건·평판 반응, 대사 말풍선.
// 호스트가 intent를 실행한다. verified/applied=false — 본편 배선·실기기 미검증.
// v1.1.0 (닷 HOLD 8156241979): 근접+라운드로빈(최대 대기 보장, think 상한 16 강제),
// 동일 tick replay 무부작용/변형 conflict/restore 동일 tick 차단, 화재·괴물 대피가
// 평판·교류보다 우선, 위치는 고정 ID+호스트 등록 목적지만, restore 완전 검증·원자 복원
// (action·seed·설정 보존, 비정상 입력 fail-closed), 소문 만료+bounded 중복 ledger,
// 밀집·소문 동시 최악 케이스 관계/전파 예산 상한.
// v1.2.0 (닷 HOLD 8158521701): 모든 mutator 공유 busy/generation fence. 입력
// descriptor Proxy trap의 동기 재진입 mutator는 REENTRANT 거부, dispose는 deferred로
// 기록해 외곽 commit을 중단한 뒤 적용한다(폐기 객체 재생성·revision 역행 방지).
export const MODULE_ID = 'dark_salt_living_village_v1';
export const MODULE_VERSION = '1.2.0';
export const BLOCK_META = Object.freeze({ id: MODULE_ID, version: MODULE_VERSION, kind: 'lifecycle', deps: Object.freeze([]) });
// maxWaitTicks: 기본 예산(16, 라운드로빈 예약 8)에서 256 NPC 기준 최대 대기 상한.
// 예산을 줄이면 상한은 ceil(npc수/예약슬롯)으로 커지며 tick 결과 waitBoundTicks로 보고한다.
export const PERF_BUDGET = Object.freeze({
  maxNpcs: 256, maxThinkPerTick: 16, maxRumors: 64, maxRelations: 4096, maxLineChars: 40,
  maxWaitTicks: 32, maxRumorLedger: 512, maxDestinations: 64,
  maxRelationPairsPerTick: 128, maxRumorChecksPerTick: 1024, moduleBytesCap: 65536,
});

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
// 고정 위치 ID: intent.location은 항상 이 집합, 호스트 등록 목적지, 또는 NPC home 중 하나다.
// 좌표 객체 등 임의 값은 절대 그대로 반환하지 않는다.
const FIXED_LOCATIONS = new Set([...Object.values(JOBS).map((j) => j.work), 'square', 'market', 'inn', 'gate']);
const ACTIONS = new Set(['help_fire', 'flee', 'shelter', 'defend', 'gather', 'patrol', 'sleep', 'work', 'social', 'home', 'avoid_player', 'approach_player']);
const fail = (reason) => Object.freeze({ ok: false, reason, verified: false, applied: false });
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const isId = (v) => typeof v === 'string' && ID_RE.test(v) && v !== '__proto__' && v !== 'constructor' && v !== 'prototype';
function isPlain(v) {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return false;
  try { const p = Object.getPrototypeOf(v); return p === Object.prototype || p === null; } catch { return false; }
}
// descriptor로만 읽어 plain 복사본을 만든다. getter/Proxy trap/throw는 전부 null(fail-closed).
// 호출자 객체를 이후에 다시 읽지 않으므로 TOCTOU도 없다.
function readPlain(v, allowed) {
  try {
    if (!isPlain(v)) return null;
    const out = {};
    for (const k of Reflect.ownKeys(v)) {
      if (typeof k !== 'string' || !allowed.has(k)) return null;
      const d = Object.getOwnPropertyDescriptor(v, k);
      if (!d || !('value' in d)) return null;
      out[k] = d.value;
    }
    return out;
  } catch { return null; }
}
function readArray(v, cap) {
  try {
    if (!Array.isArray(v)) return null;
    const lenD = Object.getOwnPropertyDescriptor(v, 'length');
    if (!lenD || !('value' in lenD) || !Number.isSafeInteger(lenD.value) || lenD.value < 0 || lenD.value > cap) return null;
    const len = lenD.value;
    for (const k of Reflect.ownKeys(v)) {
      if (k === 'length') continue;
      if (typeof k !== 'string' || !/^(0|[1-9][0-9]*)$/.test(k) || Number(k) >= len) return null;
    }
    const out = new Array(len);
    for (let i = 0; i < len; i++) {
      const d = Object.getOwnPropertyDescriptor(v, String(i));
      if (!d || !('value' in d)) return null; // hole/getter 거부
      out[i] = d.value;
    }
    return out;
  } catch { return null; }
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

const LINE_IDS = new Set();
for (const [kind, groups] of Object.entries(LINES)) {
  for (const pool of Object.values(groups)) for (const text of pool) LINE_IDS.add(kind + ':' + text);
}

export function createLivingVillage(rawOpts = {}) {
  const opts = readPlain(rawOpts, new Set(['seed', 'maxThinkPerTick', 'destinations']));
  if (!opts) return fail('BAD_OPTS');
  if (opts.seed !== undefined && !Number.isSafeInteger(opts.seed)) return fail('BAD_OPTS');
  if (opts.maxThinkPerTick !== undefined && !Number.isSafeInteger(opts.maxThinkPerTick)) return fail('BAD_OPTS');
  // 호스트 목적지 계약: 호스트가 미리 등록한 위치 ID만 playerLocation으로 쓸 수 있다.
  let destinations = new Set();
  if (opts.destinations !== undefined) {
    const list = readArray(opts.destinations, PERF_BUDGET.maxDestinations);
    if (!list) return fail('BAD_OPTS');
    for (const d of list) {
      if (!isId(d) || FIXED_LOCATIONS.has(d) || destinations.has(d)) return fail('BAD_OPTS');
      destinations.add(d);
    }
  }
  let seed = opts.seed === undefined ? 1 : opts.seed;
  // 실제 상한 강제: 64를 넣어도 16이다.
  let maxThink = clamp(opts.maxThinkPerTick === undefined ? PERF_BUDGET.maxThinkPerTick : opts.maxThinkPerTick, 1, PERF_BUDGET.maxThinkPerTick);
  let disposed = false, revision = 0, lastTick = -1;
  let busy = false, generation = 0, disposePending = false;
  const fenceAlive = (gen) => !disposed && !disposePending && gen === generation;
  function applyDispose() {
    disposed = true; disposePending = false;
    npcs.clear(); relations.clear(); rumors.clear(); rumorLedger.clear();
    lastTickResult = null; lastTickDigest = null;
  }
  // 모든 mutator는 이 fence를 통과한다. trap 안 중첩 호출은 상태 변경 없이 거부되고,
  // 중첩 dispose는 generation을 올려 외곽이 commit 직전 재검사에서 중단하게 한다.
  function runMutator(fn) {
    if (disposed) return fail('DISPOSED');
    if (busy) return fail('REENTRANT');
    busy = true;
    const gen = generation;
    try { return fn(gen); } finally { busy = false; if (disposePending) applyDispose(); }
  }
  let thinkSeq = 0, addCounter = 0;              // 라운드로빈 순서 (복원 시 보존)
  let lastTickDigest = null, lastTickRevision = -1, lastTickResult = null;
  let restoredBarrier = -1;                      // restore 후 동일 tick 차단
  const npcs = new Map();       // id -> npc
  const relations = new Map();  // "a|b" sorted -> affinity
  const rumors = new Map();     // id -> {id,topic,valence,strength,knownBy:Set,canonical,sourceId,createdTick,spreadCursor}
  const rumorLedger = new Map(); // 만료된 소문 id -> canonical (bounded, 중복/부활 차단)
  const relKey = (a, b) => (a < b ? a + '|' + b : b + '|' + a);
  const affinityOf = (a, b) => relations.get(relKey(a, b)) || 0;

  function addNpcInner(raw, gen) {
    if (disposed) return fail('DISPOSED');
    if (revision >= Number.MAX_SAFE_INTEGER - 1 || addCounter >= Number.MAX_SAFE_INTEGER - 1) return fail('REVISION_OVERFLOW');
    const input = readPlain(raw, new Set(['id', 'job', 'traits', 'home']));
    if (!fenceAlive(gen)) return fail('DISPOSED');
    if (!input) return fail('BAD_NPC');
    const { id, job } = input;
    if (!isId(id)) return fail('BAD_ID');
    if (npcs.has(id)) return fail('DUPLICATE_ID');
    if (npcs.size >= PERF_BUDGET.maxNpcs) return fail('NPC_CAP');
    if (typeof job !== 'string' || !Object.prototype.hasOwnProperty.call(JOBS, job)) return fail('BAD_JOB');
    const traits = {};
    const t = input.traits === undefined ? {} : readPlain(input.traits, new Set(TRAITS));
    if (!fenceAlive(gen)) return fail('DISPOSED');
    if (!t) return fail('BAD_TRAITS');
    for (const k of TRAITS) {
      const v = t[k] === undefined ? (hashStr(id + k + seed) % 4) : t[k];
      if (!Number.isSafeInteger(v) || v < 0 || v > 3) return fail('BAD_TRAIT_VALUE');
      traits[k] = v;
    }
    const home = input.home === undefined ? 'home_' + id : input.home;
    if (!isId(home)) return fail('BAD_HOME');
    if (!fenceAlive(gen)) return fail('DISPOSED'); // commit 직전 재검사
    npcs.set(id, {
      id, job, traits, home, location: home, action: null, mood: 0,
      lastLineId: null, lineCooldownUntil: -1,
      lastThinkTick: -1, lastThinkSeq: thinkSeq, enqueueSeq: ++addCounter,
    });
    revision++;
    return Object.freeze({ ok: true, id, job, verified: false, applied: false });
  }

  function injectRumorInner(raw, gen) {
    if (disposed) return fail('DISPOSED');
    if (revision >= Number.MAX_SAFE_INTEGER - 1) return fail('REVISION_OVERFLOW');
    const input = readPlain(raw, new Set(['id', 'topic', 'valence', 'strength', 'sourceId']));
    if (!fenceAlive(gen)) return fail('DISPOSED');
    if (!input) return fail('BAD_RUMOR');
    const { id, topic, valence, strength, sourceId } = input;
    if (!isId(id)) return fail('BAD_RUMOR_ID');
    if (!RUMOR_TOPICS.has(topic)) return fail('BAD_TOPIC');
    if (!Number.isFinite(valence) || valence < -1 || valence > 1) return fail('BAD_VALENCE');
    if (!Number.isFinite(strength) || strength <= 0 || strength > 1) return fail('BAD_STRENGTH');
    if (typeof sourceId !== 'string' || !npcs.has(sourceId)) return fail('UNKNOWN_SOURCE');
    const canonical = [id, topic, valence, strength, sourceId].join('|');
    const prev = rumors.get(id);
    if (prev) return prev.canonical === canonical
      ? Object.freeze({ ok: true, replayed: true, expired: false, verified: false, applied: false })
      : fail('RUMOR_ID_CONFLICT');
    const dead = rumorLedger.get(id);
    if (dead !== undefined) return dead === canonical
      ? Object.freeze({ ok: true, replayed: true, expired: true, verified: false, applied: false })
      : fail('RUMOR_ID_CONFLICT');
    if (rumors.size >= PERF_BUDGET.maxRumors) return fail('RUMOR_CAP');
    if (!fenceAlive(gen)) return fail('DISPOSED'); // commit 직전 재검사
    rumors.set(id, { id, topic, valence, strength, knownBy: new Set([sourceId]), canonical, sourceId, createdTick: lastTick, spreadCursor: 0 });
    revision++;
    return Object.freeze({ ok: true, replayed: false, expired: false, verified: false, applied: false });
  }

  function phaseOf(hour) { return hour < 5 ? 'night' : hour < 9 ? 'morning' : hour < 17 ? 'day' : hour < 21 ? 'evening' : 'night'; }
  function repTier(rep) { return rep >= 60 ? 'loved' : rep >= 20 ? 'liked' : rep > -20 ? 'neutral' : rep > -60 ? 'disliked' : 'feared'; }
  function affTier(a) { return a >= 50 ? 'close' : a >= 15 ? 'friend' : a > -15 ? 'stranger' : 'grudge'; }

  function pickLine(npc, ctx, tick) {
    if (tick < npc.lineCooldownUntil) return null;
    const pools = [];
    // 화재·괴물 대피 중에는 사건 대사만: 소문·평판·교류 대사가 대피를 덮지 않는다.
    if (ctx.event === 'fire' || ctx.event === 'monster_near') pools.push(['event', LINES.event[ctx.event]]);
    const known = pools.length ? [] : [...rumors.values()].filter((r) => r.knownBy.has(npc.id) && r.strength > 0.15);
    if (!pools.length && ctx.event !== 'none' && LINES.event[ctx.event]) pools.push(['event', LINES.event[ctx.event]]);
    if (known.length && npc.traits.gossip >= 1) pools.push(['rumor', LINES.rumor[known[hashStr(npc.id + tick) % known.length].topic]]);
    if (!pools.length || (ctx.event !== 'fire' && ctx.event !== 'monster_near')) {
      if (ctx.playerNear) {
        pools.push(['reputation', LINES.reputation[repTier(ctx.reputation)]]);
        if (ctx.talkTargetId && npcs.has(ctx.talkTargetId)) pools.push(['affinity', LINES.affinity[affTier(affinityOf(npc.id, ctx.talkTargetId))]]);
      }
      pools.push(['job', LINES.job[npc.job]], ['weather', LINES.weather[ctx.weather]], ['time', LINES.time[phaseOf(ctx.hour)]]);
    }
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
    // 우선순위: 화재/괴물 대피 > 평판(회피·접근) > 일상 일과·교류.
    const emergency = ctx.event === 'fire' || ctx.event === 'monster_near';
    if (ctx.event === 'fire') { action = npc.traits.diligence >= 2 ? 'help_fire' : 'flee'; location = action === 'help_fire' ? 'square' : npc.home; }
    else if (ctx.event === 'monster_near') {
      if (npc.job === 'guard') { action = 'defend'; location = 'gate'; }
      else { action = 'shelter'; location = npc.home; }
    }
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
    if (!emergency && ctx.playerNear && ctx.reputation <= -60 && npc.job !== 'guard') { action = 'avoid_player'; location = npc.home; }
    else if (!emergency && ctx.playerNear && ctx.reputation >= 60 && npc.traits.kindness >= 2 && phase !== 'night') {
      // playerLocation은 tick에서 검증된 고정/호스트 목적지 ID이거나 null이다.
      action = 'approach_player'; location = ctx.playerLocation || location;
    }
    npc.location = location; npc.action = action;
    npc.mood = clamp(npc.mood + (ctx.event === 'festival' ? 5 : emergency ? -8 : badWeather ? -1 : 0), -100, 100);
    const dialogue = pickLine(npc, ctx, tick);
    return Object.freeze({ npcId: npc.id, action, location, mood: npc.mood, dialogue });
  }

  function tickInner(raw, gen) {
    if (disposed) return fail('DISPOSED');
    if (revision >= Number.MAX_SAFE_INTEGER - 1 || thinkSeq >= Number.MAX_SAFE_INTEGER - PERF_BUDGET.maxThinkPerTick) return fail('REVISION_OVERFLOW');
    const input = readPlain(raw, new Set(['tick', 'hour', 'weather', 'event', 'reputation', 'playerLocation', 'playerNearIds', 'talkTargetId']));
    if (!fenceAlive(gen)) return fail('DISPOSED');
    if (!input) return fail('BAD_TICK');
    const t = input.tick;
    if (!Number.isSafeInteger(t) || t < 0) return fail('BAD_TICK_ID');
    const hour = input.hour === undefined ? 12 : input.hour;
    if (!Number.isFinite(hour) || hour < 0 || hour >= 24) return fail('BAD_HOUR');
    const weather = input.weather === undefined ? 'clear' : input.weather;
    if (!WEATHERS.has(weather)) return fail('BAD_WEATHER');
    const event = input.event === undefined ? 'none' : input.event;
    if (!EVENTS.has(event)) return fail('BAD_EVENT');
    const reputation = input.reputation === undefined ? 0 : input.reputation;
    if (!Number.isFinite(reputation) || reputation < -100 || reputation > 100) return fail('BAD_REPUTATION');
    // 위치 계약: 고정 ID, 호스트 등록 목적지, NPC home만 허용. 그 외(좌표 객체 포함) fail-closed.
    let playerLocation = null;
    if (input.playerLocation !== undefined && input.playerLocation !== null) {
      const p = input.playerLocation;
      const isHome = typeof p === 'string' && [...npcs.values()].some((n) => n.home === p);
      if (typeof p !== 'string' || !(FIXED_LOCATIONS.has(p) || destinations.has(p) || isHome)) return fail('BAD_PLAYER_LOCATION');
      playerLocation = p;
    }
    let talkTargetId = null;
    if (input.talkTargetId !== undefined && input.talkTargetId !== null) {
      if (typeof input.talkTargetId !== 'string' || !npcs.has(input.talkTargetId)) return fail('BAD_TALK_TARGET');
      talkTargetId = input.talkTargetId;
    }
    const near = new Set();
    if (input.playerNearIds !== undefined) {
      const list = readArray(input.playerNearIds, PERF_BUDGET.maxNpcs);
      if (!list) return fail('BAD_NEAR');
      for (const id of list) { if (typeof id !== 'string' || !npcs.has(id)) return fail('BAD_NEAR_ID'); near.add(id); }
    }
    if (!fenceAlive(gen)) return fail('DISPOSED'); // 입력 snapshot 완료 직후·commit 전 재검사
    // #926 계약: 동일 tick+동일 정규화 payload = replay(무부작용, 캐시 결과),
    // 변형 payload 또는 중간 상태 변경 = conflict, restore 후 동일 tick = 차단.
    const digest = JSON.stringify([t, hour + 0, weather, event, reputation + 0, playerLocation, [...near].sort(), talkTargetId]);
    if (t < lastTick) return fail('TICK_REGRESSION');
    if (t === restoredBarrier) return fail('TICK_REPLAY_AFTER_RESTORE');
    if (t === lastTick) {
      if (digest === lastTickDigest && revision === lastTickRevision && lastTickResult) {
        return Object.freeze({ ...lastTickResult, replayed: true });
      }
      return fail('TICK_CONFLICT');
    }
    const elapsed = lastTick < 0 ? 1 : t - lastTick;
    const all = [...npcs.values()];
    // 근접 우선 + 라운드로빈: 예산 절반은 가장 오래 기다린 NPC에게 예약해
    // 근접 NPC가 상한을 독점해도 전원 최대 대기(ceil(N/예약)) 안에 think한다.
    const budget = Math.min(maxThink, PERF_BUDGET.maxThinkPerTick);
    const reserved = budget === 1 ? 1 : Math.ceil(budget / 2);
    const byWait = (a, b) => (a.lastThinkSeq - b.lastThinkSeq) || (a.enqueueSeq - b.enqueueSeq);
    const sorted = [...all].sort(byWait);
    const selected = new Set(sorted.slice(0, Math.min(reserved, sorted.length)));
    const nearSorted = sorted.filter((n) => near.has(n.id));
    // 근접 채우기는 예약 슬롯 밖(budget-reserved개)만 쓴다. 남은 자리는 오래 기다린 순.
    for (const n of nearSorted) { if (selected.size >= budget) break; selected.add(n); }
    for (const n of sorted) { if (selected.size >= budget) break; selected.add(n); }
    const thinking = [...selected].sort((a, b) => (near.has(b.id) - near.has(a.id)) || byWait(a, b));
    const intents = thinking.map((n) => {
      n.lastThinkTick = t; n.lastThinkSeq = ++thinkSeq;
      return decide(n, { hour, weather, event, reputation, playerNear: near.has(n.id), playerLocation, talkTargetId }, t);
    });
    // 관계: 위치별 그룹 + think한 NPC당 최대 8명 파트너(틱마다 회전) => 틱당 최대 128쌍.
    const byLoc = new Map();
    for (const n of all) {
      if (n.action !== 'social' && n.action !== 'gather') continue;
      if (!byLoc.has(n.location)) byLoc.set(n.location, []);
      byLoc.get(n.location).push(n.id);
    }
    let relationPairs = 0;
    const seenPairs = new Set();
    for (const n of thinking) {
      if (n.action !== 'social' && n.action !== 'gather') continue;
      const ids = byLoc.get(n.location) || [];
      if (ids.length < 2) continue;
      const idx = ids.indexOf(n.id);
      const partners = Math.min(8, ids.length - 1);
      const offset = ids.length - 1 > partners ? ((t % (ids.length - 1)) * partners) % (ids.length - 1) : 0;
      for (let j = 0; j < partners; j++) {
        const other = ids[(idx + 1 + ((offset + j) % (ids.length - 1))) % ids.length];
        const key = relKey(n.id, other);
        if (seenPairs.has(key)) continue;
        seenPairs.add(key);
        relationPairs++;
        if (relations.size >= PERF_BUDGET.maxRelations && !relations.has(key)) continue;
        const b = npcs.get(other);
        const delta = (n.traits.kindness + b.traits.kindness >= 4 ? 2 : 1) - (n.traits.temper + b.traits.temper >= 5 ? 3 : 0);
        relations.set(key, clamp(affinityOf(n.id, other) + delta, -100, 100));
      }
    }
    // 소문: 경과 틱만큼 감쇠, strength 0 이하면 전파 없이 만료해 bounded ledger로 이동.
    let expiredRumors = 0;
    for (const r of [...rumors.values()]) {
      r.strength = Math.round((r.strength - 0.01 * elapsed) * 1e6) / 1e6;
      if (r.strength <= 0) {
        rumors.delete(r.id);
        rumorLedger.set(r.id, r.canonical);
        while (rumorLedger.size > PERF_BUDGET.maxRumorLedger) rumorLedger.delete(rumorLedger.keys().next().value);
        expiredRumors++;
      }
    }
    // 전파: 위치별 후보 그룹화 + 소문당 틱 검사 상한(커서 회전) => 틱당 최대 1024검사.
    const locGroups = new Map();
    for (const n of all) {
      if (!locGroups.has(n.location)) locGroups.set(n.location, []);
      locGroups.get(n.location).push(n.id);
    }
    const perRumorCap = Math.max(1, Math.floor(PERF_BUDGET.maxRumorChecksPerTick / PERF_BUDGET.maxRumors));
    let rumorChecks = 0;
    for (const r of rumors.values()) {
      if (r.strength <= 0) continue; // strength 0 전파 중지 (만료 처리 후 방어)
      const bestTeller = new Map(); // location -> gossip 가장 높은 아는 NPC
      for (const kid of r.knownBy) {
        const teller = npcs.get(kid);
        if (!teller || teller.traits.gossip === 0) continue;
        const cur = bestTeller.get(teller.location);
        if (!cur || teller.traits.gossip > cur.traits.gossip || (teller.traits.gossip === cur.traits.gossip && teller.id < cur.id)) {
          bestTeller.set(teller.location, teller);
        }
      }
      // 후보 목록을 전부 만들지 않는다: 위치 그룹 슬롯을 커서부터 최대 2*cap개만 스캔한다.
      const locs = [...bestTeller.keys()].sort();
      let totalSlots = 0;
      for (const loc of locs) totalSlots += (locGroups.get(loc) || []).length;
      if (!totalSlots) { r.spreadCursor = 0; continue; }
      const start = r.spreadCursor % totalSlots;
      const scanCap = Math.min(perRumorCap * 2, totalSlots);
      const newly = [];
      let scanned = 0; let checked = 0;
      while (scanned < scanCap && checked < perRumorCap) {
        let slot = (start + scanned) % totalSlots;
        scanned++;
        let id = null; let teller = null;
        for (const loc of locs) {
          const group = locGroups.get(loc) || [];
          if (slot < group.length) { id = group[slot]; teller = bestTeller.get(loc); break; }
          slot -= group.length;
        }
        if (id === null || r.knownBy.has(id)) continue;
        checked++; rumorChecks++;
        if ((hashStr(r.id + teller.id + id + t) % 4) < teller.traits.gossip) newly.push(id);
      }
      r.spreadCursor = (start + scanned) % totalSlots;
      for (const id of newly) r.knownBy.add(id);
    }
    revision++;
    lastTick = t;
    lastTickDigest = digest;
    lastTickRevision = revision;
    const result = Object.freeze({
      ok: true, tick: t, replayed: false, intents: Object.freeze(intents),
      deferred: all.length - thinking.length, npcCount: npcs.size,
      thinkBudget: budget,
      waitBoundTicks: all.length ? Math.ceil(all.length / reserved) : 0,
      relationPairs, rumorChecks, expiredRumors,
      rumorSpread: Object.freeze([...rumors.values()].map((r) => Object.freeze({ id: r.id, topic: r.topic, known: r.knownBy.size, strength: +r.strength.toFixed(3) }))),
      verified: false, applied: false,
    });
    lastTickResult = result;
    return result;
  }

  function serialize() {
    if (disposed) return fail('DISPOSED');
    if (busy) return fail('REENTRANT'); // trap 안 부분 상태 snapshot 금지
    return Object.freeze({
      ok: true, version: MODULE_VERSION, revision, lastTick,
      seed, maxThinkPerTick: maxThink, destinations: [...destinations],
      thinkSeq, addCounter,
      npcs: [...npcs.values()].map((n) => ({
        id: n.id, job: n.job, traits: { ...n.traits }, home: n.home, location: n.location,
        action: n.action, mood: n.mood, lastLineId: n.lastLineId, lineCooldownUntil: n.lineCooldownUntil,
        lastThinkTick: n.lastThinkTick, lastThinkSeq: n.lastThinkSeq, enqueueSeq: n.enqueueSeq,
      })),
      relations: [...relations.entries()].map(([k, v]) => [k, v]),
      rumors: [...rumors.values()].map((r) => ({
        id: r.id, topic: r.topic, valence: r.valence, strength: r.strength,
        knownBy: [...r.knownBy], canonical: r.canonical, sourceId: r.sourceId,
        createdTick: r.createdTick, spreadCursor: r.spreadCursor,
      })),
      rumorLedger: [...rumorLedger.entries()].map(([k, v]) => [k, v]),
      verified: false, applied: false,
    });
  }

  function restoreInner(raw, gen) {
    if (disposed) return fail('DISPOSED');
    const startRevision = revision, startLastTick = lastTick;
    // 완전 검증 후에만 교체하는 원자 복원. 어떤 비정상 입력도 throw 없이 fail-closed.
    try {
      const snap = readPlain(raw, new Set(['ok', 'version', 'revision', 'lastTick', 'seed', 'maxThinkPerTick', 'destinations', 'thinkSeq', 'addCounter', 'npcs', 'relations', 'rumors', 'rumorLedger', 'verified', 'applied']));
      if (!fenceAlive(gen)) return fail('DISPOSED');
      if (!snap || snap.version !== MODULE_VERSION) return fail('BAD_SNAPSHOT');
      if ((snap.ok !== undefined && snap.ok !== true) || (snap.verified !== undefined && snap.verified !== false) || (snap.applied !== undefined && snap.applied !== false)) return fail('BAD_SNAPSHOT');
      if (!Number.isSafeInteger(snap.revision) || snap.revision < 0 || snap.revision >= Number.MAX_SAFE_INTEGER) return fail('BAD_SNAPSHOT_REVISION');
      if (snap.revision < revision) return fail('STALE_REVISION');
      if (!Number.isSafeInteger(snap.lastTick) || snap.lastTick < -1) return fail('BAD_SNAPSHOT_TICK');
      if (snap.lastTick < lastTick) return fail('STALE_TICK');
      if (!Number.isSafeInteger(snap.seed)) return fail('BAD_SNAPSHOT_SEED');
      if (!Number.isSafeInteger(snap.maxThinkPerTick) || snap.maxThinkPerTick < 1 || snap.maxThinkPerTick > PERF_BUDGET.maxThinkPerTick) return fail('BAD_SNAPSHOT_BUDGET');
      if (!Number.isSafeInteger(snap.thinkSeq) || snap.thinkSeq < thinkSeq) return fail('BAD_SNAPSHOT_COUNTER');
      if (!Number.isSafeInteger(snap.addCounter) || snap.addCounter < addCounter) return fail('BAD_SNAPSHOT_COUNTER');
      const destList = readArray(snap.destinations, PERF_BUDGET.maxDestinations);
      if (!destList) return fail('BAD_SNAPSHOT_DESTINATIONS');
      const newDestinations = new Set();
      for (const d of destList) {
        if (!isId(d) || FIXED_LOCATIONS.has(d) || newDestinations.has(d)) return fail('BAD_SNAPSHOT_DESTINATIONS');
        newDestinations.add(d);
      }
      const npcList = readArray(snap.npcs, PERF_BUDGET.maxNpcs);
      if (!npcList) return fail('BAD_SNAPSHOT_NPCS');
      const npcFields = new Set(['id', 'job', 'traits', 'home', 'location', 'action', 'mood', 'lastLineId', 'lineCooldownUntil', 'lastThinkTick', 'lastThinkSeq', 'enqueueSeq']);
      const newNpcs = new Map();
      const enqueueSeen = new Set();
      const homeSet = new Set();
      for (const rawNpc of npcList) {
        const pre = readPlain(rawNpc, npcFields);
        if (pre && isId(pre.home)) homeSet.add(pre.home);
      }
      for (const rawNpc of npcList) {
        const n = readPlain(rawNpc, npcFields);
        if (!n || Object.keys(n).length !== npcFields.size) return fail('BAD_SNAPSHOT_NPC');
        if (!isId(n.id) || newNpcs.has(n.id)) return fail('BAD_SNAPSHOT_NPC');
        if (typeof n.job !== 'string' || !Object.prototype.hasOwnProperty.call(JOBS, n.job)) return fail('BAD_SNAPSHOT_JOB');
        const traits = readPlain(n.traits, new Set(TRAITS));
        if (!traits || Object.keys(traits).length !== TRAITS.length) return fail('BAD_SNAPSHOT_TRAITS');
        for (const k of TRAITS) if (!Number.isSafeInteger(traits[k]) || traits[k] < 0 || traits[k] > 3) return fail('BAD_SNAPSHOT_TRAIT');
        if (!isId(n.home)) return fail('BAD_SNAPSHOT_HOME');
        if (typeof n.location !== 'string' || !(FIXED_LOCATIONS.has(n.location) || newDestinations.has(n.location) || homeSet.has(n.location))) return fail('BAD_SNAPSHOT_LOCATION');
        if (n.action !== null && !ACTIONS.has(n.action)) return fail('BAD_SNAPSHOT_ACTION');
        // 도달 가능한 action/location 조합만 허용한다.
        const locOk = n.action === null ? n.location === n.home
          : n.action === 'help_fire' || n.action === 'gather' ? n.location === 'square'
          : n.action === 'defend' || n.action === 'patrol' ? n.location === 'gate'
          : n.action === 'work' ? n.location === JOBS[n.job].work
          : n.action === 'social' ? ['market', 'inn', 'square'].includes(n.location)
          : n.action === 'approach_player' ? true
          : n.location === n.home; // flee/shelter/sleep/home/avoid_player
        if (!locOk) return fail('BAD_SNAPSHOT_ACTION_LOCATION');
        if (!Number.isSafeInteger(n.mood) || n.mood < -100 || n.mood > 100) return fail('BAD_SNAPSHOT_MOOD');
        if (n.lastLineId !== null && !LINE_IDS.has(n.lastLineId)) return fail('BAD_SNAPSHOT_LINE');
        if (!Number.isSafeInteger(n.lineCooldownUntil) || n.lineCooldownUntil < -1 || n.lineCooldownUntil > snap.lastTick + 90) return fail('BAD_SNAPSHOT_COOLDOWN');
        if ((n.lastLineId === null) !== (n.lineCooldownUntil === -1)) return fail('BAD_SNAPSHOT_COOLDOWN');
        if (!Number.isSafeInteger(n.lastThinkTick) || n.lastThinkTick < -1 || n.lastThinkTick > snap.lastTick) return fail('BAD_SNAPSHOT_THINK');
        if ((n.action === null) !== (n.lastThinkTick === -1)) return fail('BAD_SNAPSHOT_THINK');
        if (!Number.isSafeInteger(n.lastThinkSeq) || n.lastThinkSeq < 0 || n.lastThinkSeq > snap.thinkSeq) return fail('BAD_SNAPSHOT_THINK');
        if (!Number.isSafeInteger(n.enqueueSeq) || n.enqueueSeq < 1 || n.enqueueSeq > snap.addCounter || enqueueSeen.has(n.enqueueSeq)) return fail('BAD_SNAPSHOT_THINK');
        enqueueSeen.add(n.enqueueSeq);
        newNpcs.set(n.id, {
          id: n.id, job: n.job, traits: { ...traits }, home: n.home, location: n.location,
          action: n.action, mood: n.mood, lastLineId: n.lastLineId, lineCooldownUntil: n.lineCooldownUntil,
          lastThinkTick: n.lastThinkTick, lastThinkSeq: n.lastThinkSeq, enqueueSeq: n.enqueueSeq,
        });
      }
      const relList = readArray(snap.relations, PERF_BUDGET.maxRelations);
      if (!relList) return fail('BAD_SNAPSHOT_RELATIONS');
      const newRelations = new Map();
      for (const rawEntry of relList) {
        const e = readArray(rawEntry, 2);
        if (!e || e.length !== 2 || typeof e[0] !== 'string') return fail('BAD_SNAPSHOT_RELATION');
        const parts = e[0].split('|');
        if (parts.length !== 2 || !(parts[0] < parts[1]) || !newNpcs.has(parts[0]) || !newNpcs.has(parts[1])) return fail('BAD_SNAPSHOT_RELATION_ID');
        if (!Number.isSafeInteger(e[1]) || e[1] < -100 || e[1] > 100) return fail('BAD_SNAPSHOT_RELATION_VALUE');
        if (newRelations.has(e[0])) return fail('BAD_SNAPSHOT_RELATION_DUP');
        newRelations.set(e[0], e[1]);
      }
      const rumorList = readArray(snap.rumors, PERF_BUDGET.maxRumors);
      if (!rumorList) return fail('BAD_SNAPSHOT_RUMORS');
      const rumorFields = new Set(['id', 'topic', 'valence', 'strength', 'knownBy', 'canonical', 'sourceId', 'createdTick', 'spreadCursor']);
      const newRumors = new Map();
      for (const rawRumor of rumorList) {
        const r = readPlain(rawRumor, rumorFields);
        if (!r || Object.keys(r).length !== rumorFields.size) return fail('BAD_SNAPSHOT_RUMOR');
        if (!isId(r.id) || newRumors.has(r.id)) return fail('BAD_SNAPSHOT_RUMOR');
        if (!RUMOR_TOPICS.has(r.topic)) return fail('BAD_SNAPSHOT_RUMOR_TOPIC');
        if (!Number.isFinite(r.valence) || r.valence < -1 || r.valence > 1) return fail('BAD_SNAPSHOT_RUMOR_VALENCE');
        if (!Number.isFinite(r.strength) || r.strength <= 0 || r.strength > 1) return fail('BAD_SNAPSHOT_RUMOR_STRENGTH');
        if (typeof r.sourceId !== 'string' || !newNpcs.has(r.sourceId)) return fail('BAD_SNAPSHOT_RUMOR_SOURCE');
        const knownList = readArray(r.knownBy, PERF_BUDGET.maxNpcs);
        if (!knownList || knownList.length === 0) return fail('BAD_SNAPSHOT_RUMOR_KNOWN');
        const knownBy = new Set();
        for (const id of knownList) {
          if (typeof id !== 'string' || !newNpcs.has(id) || knownBy.has(id)) return fail('BAD_SNAPSHOT_RUMOR_KNOWER');
          knownBy.add(id);
        }
        if (!knownBy.has(r.sourceId)) return fail('BAD_SNAPSHOT_RUMOR_SOURCE');
        // canonical은 주입 시점 값이다: 현재 strength는 감쇠분만큼 작거나 같아야 한다.
        const cParts = typeof r.canonical === 'string' ? r.canonical.split('|') : [];
        if (cParts.length !== 5 || cParts[0] !== r.id || cParts[1] !== r.topic || cParts[4] !== r.sourceId) return fail('BAD_SNAPSHOT_RUMOR_CANONICAL');
        if (Number(cParts[2]) !== r.valence || String(Number(cParts[2])) !== cParts[2]) return fail('BAD_SNAPSHOT_RUMOR_CANONICAL');
        const origStrength = Number(cParts[3]);
        if (!Number.isFinite(origStrength) || origStrength <= 0 || origStrength > 1 || String(origStrength) !== cParts[3] || r.strength > origStrength) return fail('BAD_SNAPSHOT_RUMOR_CANONICAL');
        if (!Number.isSafeInteger(r.createdTick) || r.createdTick < -1 || r.createdTick > snap.lastTick) return fail('BAD_SNAPSHOT_RUMOR_TICK');
        if (!Number.isSafeInteger(r.spreadCursor) || r.spreadCursor < 0 || r.spreadCursor >= PERF_BUDGET.maxNpcs) return fail('BAD_SNAPSHOT_RUMOR_CURSOR');
        newRumors.set(r.id, {
          id: r.id, topic: r.topic, valence: r.valence, strength: r.strength, knownBy,
          canonical: r.canonical, sourceId: r.sourceId, createdTick: r.createdTick, spreadCursor: r.spreadCursor,
        });
      }
      const ledgerList = readArray(snap.rumorLedger, PERF_BUDGET.maxRumorLedger);
      if (!ledgerList) return fail('BAD_SNAPSHOT_LEDGER');
      const newLedger = new Map();
      for (const rawEntry of ledgerList) {
        const e = readArray(rawEntry, 2);
        if (!e || e.length !== 2 || !isId(e[0]) || typeof e[1] !== 'string') return fail('BAD_SNAPSHOT_LEDGER');
        if (newLedger.has(e[0]) || newRumors.has(e[0])) return fail('BAD_SNAPSHOT_LEDGER_DUP');
        const parts = e[1].split('|');
        if (parts.length !== 5 || parts[0] !== e[0] || !RUMOR_TOPICS.has(parts[1]) || !isId(parts[4])) return fail('BAD_SNAPSHOT_LEDGER_CANONICAL');
        const valence = Number(parts[2]); const strength = Number(parts[3]);
        if (!Number.isFinite(valence) || valence < -1 || valence > 1 || String(valence) !== parts[2]) return fail('BAD_SNAPSHOT_LEDGER_CANONICAL');
        if (!Number.isFinite(strength) || strength <= 0 || strength > 1 || String(strength) !== parts[3]) return fail('BAD_SNAPSHOT_LEDGER_CANONICAL');
        newLedger.set(e[0], e[1]);
      }
      // commit 직전: trap 재진입으로 disposed/revision/lastTick이 바뀌었으면 교체 금지.
      if (!fenceAlive(gen)) return fail('DISPOSED');
      if (revision !== startRevision || lastTick !== startLastTick) return fail('REENTRANT_STATE_CHANGED');
      // 전부 통과한 뒤에만 교체한다.
      npcs.clear(); for (const [k, v] of newNpcs) npcs.set(k, v);
      relations.clear(); for (const [k, v] of newRelations) relations.set(k, v);
      rumors.clear(); for (const [k, v] of newRumors) rumors.set(k, v);
      rumorLedger.clear(); for (const [k, v] of newLedger) rumorLedger.set(k, v);
      seed = snap.seed;
      maxThink = snap.maxThinkPerTick;
      destinations = newDestinations;
      thinkSeq = snap.thinkSeq;
      addCounter = snap.addCounter;
      revision = snap.revision + 1;
      lastTick = snap.lastTick;
      restoredBarrier = snap.lastTick;
      lastTickDigest = null; lastTickRevision = -1; lastTickResult = null;
      return Object.freeze({ ok: true, revision, verified: false, applied: false });
    } catch {
      return fail('BAD_SNAPSHOT');
    }
  }

  return Object.freeze({
    addNpc: (raw) => runMutator((gen) => addNpcInner(raw, gen)),
    injectRumor: (raw) => runMutator((gen) => injectRumorInner(raw, gen)),
    tick: (raw) => runMutator((gen) => tickInner(raw, gen)),
    serialize,
    restore: (raw) => runMutator((gen) => restoreInner(raw, gen)),
    affinityOf: (a, b) => (typeof a === 'string' && typeof b === 'string' && npcs.has(a) && npcs.has(b) ? affinityOf(a, b) : null),
    dispose() {
      if (disposed) return Object.freeze({ ok: true, already: true });
      if (busy) { // lifecycle 안전 deferred: 외곽 중단 후 runMutator finally에서 적용
        if (!disposePending) { disposePending = true; generation++; }
        return Object.freeze({ ok: true, deferred: true });
      }
      applyDispose();
      return Object.freeze({ ok: true });
    },
    get size() { return npcs.size; },
  });
}
