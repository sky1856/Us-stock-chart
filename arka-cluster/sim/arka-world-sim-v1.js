// 아르카 성단 세계 시뮬 — 다크뮤즈엔진 순수 로직 모듈 v1.0.1
// AI 생활(일과·기분·에너지) · 시대 흐름(연/계절/시대) · 기록(연대기 해시체인)
// · 외교/전쟁/축제. 결정적(deterministic) 시드 RNG, 호스트/렌더/네트워크 없음.
// 닷 #1038(경제·교역·기체 생애)과 영역이 다르며 중복 권위를 만들지 않는다.
// verified/applied=false — 본편 배선·실기기 검증 전에는 true가 되지 않는다.
export const VERSION = '1.0.1';
export const VERIFIED = false;
export const APPLIED = false;

const MAX_DAY = 365000;          // 1000년
const MAX_FACTIONS = 16;
const MAX_AGENTS = 512;
const MAX_RECORDS = 20000;
const MAX_ADVANCE = 3660;        // 한 번에 전진 가능한 최대 일수(작업 예산)
const DAYS_PER_YEAR = 360;       // 아르카력: 12달 × 30일
const ID_RE = /^[a-zA-Z0-9][a-zA-Z0-9_.:-]{0,95}$/;
const ROLES = new Set(['knight', 'bride', 'subordinate', 'elder', 'artisan', 'archivist']);
const ACTIVITIES = {
  knight: ['patrol', 'training', 'audience', 'rest'],
  bride: ['resonance', 'study', 'audience', 'rest'],
  subordinate: ['duty', 'errand', 'duty', 'rest'],
  elder: ['council', 'study', 'audience', 'rest'],
  artisan: ['forge', 'design', 'forge', 'rest'],
  archivist: ['record', 'study', 'record', 'rest'],
};
// 시대: 누적 연수 경계. 이름은 아르카 정본(초제국 붕괴 후)에서 이어진다.
const ERAS = [
  { fromYear: 0, name: '초제국 붕괴 후' },
  { fromYear: 50, name: '황혼과 새벽의 대립기' },
  { fromYear: 150, name: '공방의 시대' },
  { fromYear: 300, name: '기록자의 시대' },
  { fromYear: 600, name: '별의 신부들의 시대' },
];

const die = (m) => { throw new RangeError('ArkaWorldSim: ' + m); };
const isInt = (v, lo, hi) => Number.isSafeInteger(v) && v >= lo && v <= hi;
const int = (v, lo, hi, m) => (isInt(v, lo, hi) ? v : die(m));
const id = (v, m = 'id') => (typeof v === 'string' && ID_RE.test(v) ? v : die(m));
const label = (v, m = 'label') =>
  (typeof v === 'string' && v.length > 0 && v.length <= 120 ? v : die(m));
const cmp = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

// 적대적 입력 방어: 평문 데이터만, getter/toString/then 호출 금지, Proxy는 실패로 닫는다.
function snapshotPlain(value, depth = 0) {
  if (depth > 12) die('input too deep');
  if (value === null || typeof value === 'number' || typeof value === 'boolean' ||
      typeof value === 'string') {
    if (typeof value === 'number' && !Number.isFinite(value)) die('non-finite number');
    return value;
  }
  if (typeof value !== 'object') die('non-plain input');
  let proto;
  try { proto = Object.getPrototypeOf(value); } catch { die('hostile input'); }
  if (Array.isArray(value)) {
    if (value.length > 4096) die('input array too large');
    const out = [];
    for (let i = 0; i < value.length; i++) {
      const d = Object.getOwnPropertyDescriptor(value, i);
      if (!d || !('value' in d)) die('hostile array element');
      out.push(snapshotPlain(d.value, depth + 1));
    }
    return out;
  }
  if (proto !== Object.prototype && proto !== null) die('non-plain object');
  let keys;
  try { keys = Object.keys(value); } catch { die('hostile input'); }
  if (keys.length > 256) die('input object too large');
  const out = {};
  for (const k of keys) {
    if (k === '__proto__' || k === 'constructor' || k === 'prototype') die('forbidden key');
    const d = Object.getOwnPropertyDescriptor(value, k);
    if (!d || !('value' in d)) die('hostile property');
    out[k] = snapshotPlain(d.value, depth + 1);
  }
  return out;
}
const freezeDeep = (v) => {
  if (v && typeof v === 'object' && !Object.isFrozen(v)) {
    for (const x of Object.values(v)) freezeDeep(x);
    Object.freeze(v);
  }
  return v;
};
function hashStr(s) { // FNV-1a — 변조 탐지용, 권위/인증 아님
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return (h >>> 0).toString(16).padStart(8, '0');
}
// 저장 무결성: revision/day/연대기(checkpoint·recordSeq·lastHash)·전체 상태를
// 하나의 해시로 결합한다. 변조 탐지용이며 인증/권위가 아니다(호스트 권위 별도).
function canonical(v) {
  if (Array.isArray(v)) return '[' + v.map(canonical).join(',') + ']';
  if (v && typeof v === 'object')
    return '{' + Object.keys(v).sort().map((k) =>
      JSON.stringify(k) + ':' + canonical(v[k])).join(',') + '}';
  return JSON.stringify(v);
}
function hashWide(str) { // cyrb53 ×2 시드 — 32 hex
  const one = (seed) => {
    let h1 = 0xdeadbeef ^ seed, h2 = 0x41c6ce57 ^ seed;
    for (let i = 0; i < str.length; i++) {
      const ch = str.charCodeAt(i);
      h1 = Math.imul(h1 ^ ch, 2654435761);
      h2 = Math.imul(h2 ^ ch, 1597334677);
    }
    h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
    h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
    return (h2 >>> 0).toString(16).padStart(8, '0') +
           (h1 >>> 0).toString(16).padStart(8, '0');
  };
  return one(0) + one(1);
}
const integrityOf = (payload) => hashWide(canonical(payload));
const SAVE_KEYS = ['version', 'definitionId', 'day', 'revision', 'agentState',
  'relations', 'wars', 'records', 'recordSeq', 'lastHash', 'checkpointHash',
  'integrity'];
const RECORD_KINDS = new Set(['era', 'festival', 'war-start', 'war-end', 'year']);
const ACTIVITY_SET = new Set([...Object.values(ACTIVITIES).flat(), 'festival']);

// 결정적 RNG: (seed, day, salt) 순수 함수 — 같은 입력은 언제나 같은 결과.
function rand01(seed, day, salt) {
  let h = (seed ^ Math.imul(day + 1, 2654435761) ^ Math.imul(salt + 1, 40503)) >>> 0;
  h ^= h >>> 15; h = Math.imul(h, 2246822519); h ^= h >>> 13;
  return (h >>> 0) / 4294967296;
}

function parseDefinition(raw) {
  const def = snapshotPlain(raw);
  if (!def || typeof def !== 'object' || Array.isArray(def)) die('definition');
  const seed = int(def.seed ?? 1, 0, 0xffffffff, 'seed');
  if (!Array.isArray(def.factions) || def.factions.length < 2 ||
      def.factions.length > MAX_FACTIONS) die('factions');
  const factions = new Map();
  for (const f of def.factions) {
    const fid = id(f.id, 'faction id');
    if (factions.has(fid)) die('duplicate faction');
    factions.set(fid, {
      id: fid, name: label(f.name, 'faction name'),
      power: int(f.power ?? 50, 0, 1000, 'faction power'),
      festivalDay: int(f.festivalDay ?? 0, 0, DAYS_PER_YEAR - 1, 'festivalDay'),
    });
  }
  if (!Array.isArray(def.agents) || def.agents.length < 1 ||
      def.agents.length > MAX_AGENTS) die('agents');
  const agents = new Map();
  for (const a of def.agents) {
    const aid = id(a.id, 'agent id');
    if (agents.has(aid)) die('duplicate agent');
    if (!factions.has(a.faction)) die('agent faction');
    if (!ROLES.has(a.role)) die('agent role');
    agents.set(aid, {
      id: aid, name: label(a.name, 'agent name'), faction: a.faction, role: a.role,
      // 성격: -100..100, 일과 선택과 기분 변화에 결정적으로 반영
      diligence: int(a.diligence ?? 0, -100, 100, 'diligence'),
      sociability: int(a.sociability ?? 0, -100, 100, 'sociability'),
    });
  }
  // 초기 외교 관계: 생략 시 0(중립). 자기 자신/중복 쌍/미지 세력은 거부.
  const relations = new Map(); // "a|b" (a<b) -> -100..100
  const relKey = (x, y) => (cmp(x, y) < 0 ? x + '|' + y : y + '|' + x);
  for (const f of factions.keys()) for (const g of factions.keys())
    if (cmp(f, g) < 0) relations.set(relKey(f, g), 0);
  for (const r of def.relations ?? []) {
    if (!factions.has(r.a) || !factions.has(r.b) || r.a === r.b) die('relation pair');
    const k = relKey(r.a, r.b);
    if (r.value !== undefined) relations.set(k, int(r.value, -100, 100, 'relation value'));
  }
  const definitionId = hashStr(JSON.stringify({
    seed, factions: [...factions.values()], agents: [...agents.values()],
    relations: [...relations.entries()].sort(),
  }));
  return { seed, factions, agents, relations, relKey, definitionId };
}

export function createArkaWorldSim(rawDefinition) {
  const def = parseDefinition(rawDefinition);
  let day = 0;
  let revision = 0;
  let busy = false; // 재진입 울타리
  const agentState = new Map([...def.agents.keys()].map((k) =>
    [k, { mood: 0, energy: 80, activity: 'rest' }]));
  const relations = new Map(def.relations);
  const wars = new Map(); // relKey -> {sinceDay, a, b}
  const records = [];     // 연대기: {seq, day, kind, actors, note, prev, hash}
  let recordSeq = 0;
  let lastHash = '00000000';
  let checkpointHash = '00000000'; // 기록 상한 도달 시 밀려난 역사의 결합 해시
  const factionIds = [...def.factions.keys()].sort(cmp);
  const agentIds = [...def.agents.keys()].sort(cmp);

  const yearOf = (d) => Math.floor(d / DAYS_PER_YEAR);
  const eraOf = (d) => {
    const y = yearOf(d); let cur = ERAS[0];
    for (const e of ERAS) if (y >= e.fromYear) cur = e;
    return cur.name;
  };
  function record(kind, actors, note) {
    const entry = {
      seq: recordSeq++, day, kind, actors: [...actors], note,
      prev: lastHash, hash: '',
    };
    entry.hash = hashStr([entry.seq, entry.day, kind, actors.join(','), note, lastHash].join('|'));
    lastHash = entry.hash;
    records.push(entry);
    if (records.length > MAX_RECORDS) {
      const evicted = records.splice(0, records.length - MAX_RECORDS);
      for (const e of evicted) checkpointHash = hashStr(checkpointHash + '|' + e.hash);
    }
    return entry;
  }
  record('era', [], eraOf(0) + ' 시작');

  function guard(fn) {
    if (busy) die('reentrant call');
    busy = true;
    try { return fn(); } finally { busy = false; }
  }

  function stepDay() {
    day++;
    const dayOfYear = day % DAYS_PER_YEAR;
    // 1) AI 생활: 역할+성격으로 일과 결정, 기분/에너지 경계 내 갱신
    for (let i = 0; i < agentIds.length; i++) {
      const a = def.agents.get(agentIds[i]);
      const s = agentState.get(a.id);
      const acts = ACTIVITIES[a.role];
      const r = rand01(def.seed, day, i * 7 + 1);
      // 근면할수록 휴식 확률 감소, 사교적일수록 audience 계열 선호
      let idx = Math.floor(r * acts.length) % acts.length;
      if (acts[idx] === 'rest' && a.diligence > 40 && r > 0.25) idx = 0;
      if (a.sociability > 40 && acts.includes('audience') && r < 0.3)
        idx = acts.indexOf('audience');
      s.activity = acts[idx];
      const resting = s.activity === 'rest';
      s.energy = clamp(s.energy + (resting ? 30 : -12), 0, 100);
      if (s.energy === 0) s.activity = 'rest'; // 탈진 시 강제 휴식(다음 날 회복)
      s.mood = clamp(s.mood + (resting ? 2 : a.diligence >= 0 ? 1 : -1), -100, 100);
    }
    // 2) 축제: 세력별 연례 축제일 — 소속원 기분 상승, 타 세력과 관계 소폭 개선
    for (const fid of factionIds) {
      const f = def.factions.get(fid);
      if (dayOfYear !== f.festivalDay || day === 0) continue;
      for (const aid of agentIds) {
        const a = def.agents.get(aid);
        if (a.faction === fid) {
          const s = agentState.get(aid);
          s.mood = clamp(s.mood + 15, -100, 100);
          s.activity = 'festival';
        }
      }
      for (const gid of factionIds) {
        if (gid === fid) continue;
        const k = def.relKey(fid, gid);
        if (!wars.has(k)) relations.set(k, clamp(relations.get(k) + 3, -100, 100));
      }
      record('festival', [fid], f.name + ' 축제');
    }
    // 3) 외교/전쟁: 관계가 임계 아래로 오래 머물면 개전, 소모전 후 강화
    for (let i = 0; i < factionIds.length; i++) {
      for (let j = i + 1; j < factionIds.length; j++) {
        const a = factionIds[i], b = factionIds[j], k = def.relKey(a, b);
        const rel = relations.get(k);
        const drift = Math.floor(rand01(def.seed, day, 1000 + i * 31 + j) * 5) - 2;
        if (!wars.has(k)) {
          const next = clamp(rel + drift, -100, 100);
          relations.set(k, next);
          if (next <= -70) {
            wars.set(k, { sinceDay: day, a, b });
            record('war-start', [a, b],
              def.factions.get(a).name + ' ↔ ' + def.factions.get(b).name + ' 개전');
          }
        } else {
          // 전쟁 중: 양측 소속원 기분 하락, 관계는 -100 바닥, 확률적 강화
          for (const aid of agentIds) {
            const ag = def.agents.get(aid);
            if (ag.faction === a || ag.faction === b) {
              const s = agentState.get(aid);
              s.mood = clamp(s.mood - 2, -100, 100);
            }
          }
          relations.set(k, -100);
          const warDays = day - wars.get(k).sinceDay;
          // 최소 90일은 전쟁이 지속되고, 길어질수록 강화 확률 상승
          const peaceP = warDays < 90 ? 0 : Math.min(0.5, (warDays - 90) / 720);
          if (rand01(def.seed, day, 5000 + i * 31 + j) < peaceP) {
            wars.delete(k);
            relations.set(k, -20);
            record('war-end', [a, b],
              def.factions.get(a).name + ' ↔ ' + def.factions.get(b).name + ' 강화');
          }
        }
      }
    }
    // 4) 시대 흐름: 연초/시대 전환 기록
    if (dayOfYear === 0) {
      record('year', [], yearOf(day) + '년 시작');
      if (eraOf(day) !== eraOf(day - 1)) record('era', [], eraOf(day) + ' 시작');
    }
    revision++;
  }

  // 정확히 한 번: 같은 날 재호출은 무해한 no-op, 과거로 되돌리기는 거부.
  function advanceTo(targetDay, options) {
    return guard(() => {
      const opts = options === undefined ? {} : snapshotPlain(options);
      const maxDays = int(opts.maxDays ?? MAX_ADVANCE, 1, MAX_ADVANCE, 'maxDays');
      int(targetDay, 0, MAX_DAY, 'targetDay');
      if (targetDay < day) die('day regression');
      const end = Math.min(targetDay, day + maxDays);
      while (day < end) stepDay();
      return freezeDeep({
        day, target: targetDay, complete: day === targetDay,
        remaining: targetDay - day, revision,
      });
    });
  }

  function view() {
    return freezeDeep({
      version: VERSION, verified: VERIFIED, applied: APPLIED,
      day, year: yearOf(day), dayOfYear: day % DAYS_PER_YEAR,
      season: ['봄', '여름', '가을', '겨울'][Math.floor((day % DAYS_PER_YEAR) / 90)],
      era: eraOf(day), revision,
      factions: factionIds.map((fid) => ({ ...def.factions.get(fid) })),
      agents: agentIds.map((aid) => {
        const a = def.agents.get(aid), s = agentState.get(aid);
        return { id: a.id, name: a.name, faction: a.faction, role: a.role,
                 activity: s.activity, mood: s.mood, energy: s.energy };
      }),
      relations: [...relations.entries()].sort().map(([k, value]) => {
        const [a, b] = k.split('|');
        return { a, b, value, atWar: wars.has(k) };
      }),
      wars: [...wars.values()].map((w) => ({ ...w })),
      records: records.map((r) => ({ ...r, actors: [...r.actors] })),
      checkpointHash, lastHash, recordSeq,
    });
  }

  function buildSavePayload() {
    return {
      version: VERSION, definitionId: def.definitionId, day, revision,
      agentState: agentIds.map((aid) => ({ id: aid, ...agentState.get(aid) })),
      relations: [...relations.entries()].sort(),
      wars: [...wars.entries()].sort().map(([k, w]) => [k, { ...w }]),
      records: records.map((r) => ({ ...r, actors: [...r.actors] })),
      recordSeq, lastHash, checkpointHash,
    };
  }
  function save() {
    const payload = buildSavePayload();
    return freezeDeep({ ...payload, integrity: integrityOf(payload) });
  }

  // 복원은 내부 전용: 전체 검증 후 한 번에 커밋, 실패 시 상태 불변.
  function restoreFrom(saved, expectedRevision) {
    return guard(() => {
      const s = snapshotPlain(saved);
      if (!s || typeof s !== 'object' || Array.isArray(s)) die('save');
      if (s.version !== VERSION) die('save version');
      if (s.definitionId !== def.definitionId) die('save definition mismatch');
      // 알 수 없는/누락 필드는 거부 — 무결성 결합에서 빠지는 필드를 만들지 않는다.
      const keys = Object.keys(s).sort();
      if (keys.length !== SAVE_KEYS.length ||
          keys.some((k, i) => k !== [...SAVE_KEYS].sort()[i])) die('save fields');
      int(s.day, 0, MAX_DAY, 'save day');
      int(s.revision, 0, Number.MAX_SAFE_INTEGER - 1, 'save revision');
      // revision과 day는 한 몸: genesis(day=0,rev=0) 후 매일 둘 다 +1.
      // 같은 revision으로 day만 되돌리는 시간 롤백은 여기서 닫힌다.
      if (s.revision !== s.day) die('save revision/day mismatch');
      if (expectedRevision !== undefined) {
        int(expectedRevision, 0, Number.MAX_SAFE_INTEGER - 1, 'expectedRevision');
        if (s.revision !== expectedRevision) die('save revision mismatch');
      }
      // 최신 권위는 현재 인스턴스: revision/day 어느 쪽도 뒤로 못 간다.
      if (s.revision < revision || s.day < day) die('save rollback forbidden');
      if (typeof s.integrity !== 'string' || !/^[0-9a-f]{32}$/.test(s.integrity))
        die('save integrity hash format');
      const { integrity, ...payload } = s;
      if (integrityOf(payload) !== integrity) die('save integrity hash mismatch');
      if (!Array.isArray(s.agentState) || s.agentState.length !== agentIds.length)
        die('save agents');
      const nextAgents = new Map();
      for (const row of s.agentState) {
        if (!def.agents.has(row.id) || nextAgents.has(row.id)) die('save agent id');
        if (!ACTIVITY_SET.has(row.activity)) die('save activity');
        nextAgents.set(row.id, {
          mood: int(row.mood, -100, 100, 'save mood'),
          energy: int(row.energy, 0, 100, 'save energy'),
          activity: row.activity,
        });
      }
      if (!Array.isArray(s.relations) || s.relations.length !== relations.size)
        die('save relations');
      const nextRelations = new Map();
      for (const pair of s.relations) {
        if (!Array.isArray(pair) || pair.length !== 2) die('save relation pair');
        const [k, v] = pair;
        if (!relations.has(k) || nextRelations.has(k)) die('save relation key');
        nextRelations.set(k, int(v, -100, 100, 'save relation value'));
      }
      if (!Array.isArray(s.wars)) die('save wars');
      const nextWars = new Map();
      for (const pair of s.wars) {
        if (!Array.isArray(pair) || pair.length !== 2) die('save war pair');
        const [k, w] = pair;
        if (!relations.has(k) || nextWars.has(k)) die('save war key');
        if (!w || cmp(w.a, w.b) >= 0 || def.relKey(w.a, w.b) !== k)
          die('save war parties');
        nextWars.set(k, { sinceDay: int(w.sinceDay, 0, s.day, 'save war day'),
                          a: w.a, b: w.b });
        if (nextRelations.get(k) !== -100) die('war relation must be -100');
      }
      // genesis 기록이 항상 있으므로 연대기는 비어 있을 수 없다.
      if (!Array.isArray(s.records) || s.records.length < 1 ||
          s.records.length > MAX_RECORDS) die('save records');
      int(s.recordSeq, 0, Number.MAX_SAFE_INTEGER - 1, 'save recordSeq');
      if (typeof s.lastHash !== 'string' || !/^[0-9a-f]{8}$/.test(s.lastHash) ||
          typeof s.checkpointHash !== 'string' ||
          !/^[0-9a-f]{8}$/.test(s.checkpointHash)) die('save hash');
      // 연대기 해시체인 전체 재검증 — 중간 변조/순서 바꿈은 여기서 닫힌다.
      let prev = null, prevSeq = -1, prevDay = 0;
      const nextRecords = [];
      for (const r of s.records) {
        int(r.seq, 0, Number.MAX_SAFE_INTEGER - 1, 'record seq');
        int(r.day, 0, s.day, 'record day');
        // append-only: seq는 빈틈 없이 연속, day는 단조 비감소.
        if (prev !== null && r.seq !== prevSeq + 1) die('record order');
        if (r.day < prevDay) die('record day order');
        prevDay = r.day;
        if (!Array.isArray(r.actors) || r.actors.length > MAX_FACTIONS) die('record actors');
        for (const actor of r.actors)
          if (!def.factions.has(actor)) die('record actor');
        if (!RECORD_KINDS.has(r.kind)) die('record kind');
        label(r.note, 'record note');
        const expect = hashStr([r.seq, r.day, r.kind, r.actors.join(','),
                                r.note, r.prev].join('|'));
        if (expect !== r.hash) die('record hash mismatch');
        if (prev !== null && r.prev !== prev) die('record chain broken');
        prev = r.hash; prevSeq = r.seq;
        nextRecords.push({ seq: r.seq, day: r.day, kind: r.kind,
                           actors: [...r.actors], note: r.note,
                           prev: r.prev, hash: r.hash });
      }
      // checkpoint/recordSeq/보유 구간 결합: 밀려난 역사가 있으면 보유 구간은
      // 정확히 상한만큼이고 첫 seq가 그만큼 밀려 있으며, 없으면 genesis부터다.
      if (prev !== s.lastHash) die('save lastHash mismatch');
      if (s.recordSeq !== prevSeq + 1) die('save recordSeq mismatch');
      const firstSeq = nextRecords[0].seq;
      if (firstSeq !== Math.max(0, s.recordSeq - MAX_RECORDS) ||
          nextRecords.length !== Math.min(s.recordSeq, MAX_RECORDS))
        die('save chronicle checkpoint mismatch');
      if (firstSeq === 0 &&
          (nextRecords[0].prev !== '00000000' || nextRecords[0].day !== 0 ||
           s.checkpointHash !== '00000000'))
        die('save chronicle checkpoint mismatch');
      // 기록 하한 결합: genesis + 연례 기록 + 세력별 연례 축제는 반드시 있다.
      // 무결성 해시를 재계산해 연대기를 비우거나 genesis만 남겨도 여기서 닫힌다.
      const fullYears = Math.floor(s.day / DAYS_PER_YEAR);
      if (s.recordSeq < 1 + fullYears + factionIds.length * fullYears ||
          nextRecords[nextRecords.length - 1].day < fullYears * DAYS_PER_YEAR)
        die('save chronicle checkpoint mismatch');
      // day=0 저장은 정의가 정한 초기 상태와 정확히 같아야 한다.
      if (s.day === 0) {
        const initialAgents = agentIds.map((aid) =>
          ({ id: aid, mood: 0, energy: 80, activity: 'rest' }));
        if (nextRecords.length !== 1 || nextRecords[0].kind !== 'era' ||
            nextWars.size !== 0 ||
            canonical(s.agentState) !== canonical(initialAgents) ||
            canonical([...nextRelations.entries()].sort()) !==
              canonical([...def.relations.entries()].sort()))
          die('save initial state mismatch');
      }
      // 같은 revision이면 현재 상태와 바이트 단위로 같은 저장만 허용한다.
      // 같은 revision의 다른 상태로 교체하는 것은 최신 권위 위반이다.
      if (s.revision === revision &&
          canonical(payload) !== canonical(buildSavePayload()))
        die('save same-revision state mismatch');
      // 검증 완료 — 한 번에 커밋
      day = s.day; revision = s.revision;
      for (const [k, v] of nextAgents) agentState.set(k, v);
      relations.clear(); for (const [k, v] of nextRelations) relations.set(k, v);
      wars.clear(); for (const [k, v] of nextWars) wars.set(k, v);
      records.length = 0; records.push(...nextRecords);
      recordSeq = s.recordSeq; lastHash = s.lastHash;
      checkpointHash = s.checkpointHash;
      return freezeDeep({ day, revision, restored: true });
    });
  }

  return freezeDeep({
    advanceTo, view, save, restoreFrom,
    get day() { return day; },
    get revision() { return revision; },
    get definitionId() { return def.definitionId; },
  });
}

export function restoreArkaWorldSim(rawDefinition, saved, expectedRevision) {
  const sim = createArkaWorldSim(rawDefinition);
  sim.restoreFrom(saved, expectedRevision);
  return sim;
}
