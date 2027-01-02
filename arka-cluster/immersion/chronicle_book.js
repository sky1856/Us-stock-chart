/* 《아르카 성단》 4대 몰입 키트 — ② 만화책 연대기 (chronicle_book.js)
 * ─────────────────────────────────────────────────────────────────────────
 * "게임"이 아닌 만화책 속으로 걸어 들어간 우주 테라리움 — DOT #1038 이벤트 버스
 * (출격 · 맹세 · 의회 표결 · 정비 완료 · 공명 임계점 ≥ 85)가 기록될 때마다
 *   ① 그 순간의 실제 3D 뷰포트 저용량 스냅샷 (WebP · toDataURL('image/webp', 0.8))
 *   ② 3줄 문학적 서사 템플릿
 *   ③ DOT #1027 계약 — inWorldEra(서사 시계) vs realWorldDate(현실 연대) 분리 태그 · canonStatus
 * 을 한 장으로 엮어, localStorage 에 안전하게 보관하고 한 권의 화집처럼 페이지를 넘긴다.
 *
 * 이벤트 버스(#1038) 사건과 수동 스냅샷 분리 (#1036 후속 검수):
 *   · 수동 '현재 장면 봉인' = kind 'observation' · canonStatus 'user_snapshot'(비정본 관찰 기록)
 *     → 정본 연표(canon) 통계·필터와 섞이지 않는다.
 *   · 실제 확인된/가상 사건 = 고유 sourceId 로 기록. 같은 sourceId 재생·재실행은 store.add 가
 *     중복으로 판정해 새 장을 만들지 않는다(duplicate: true).
 *
 * 의존성 0 (브라우저 DOM/localStorage 없으면 메모리 폴백) · ES module.
 * ─────────────────────────────────────────────────────────────────────────
 */

export const CHRONICLE_SCHEMA_VERSION = 1;
export const RESONANCE_THRESHOLD = 85;
export const DEFAULT_BOOK_KEY = 'arka.cluster.chronicle-book.v1';

export const CANON_STATUS = Object.freeze({
  canon: Object.freeze({ id: 'canon', label: '정본', en: 'CANON', color: '#e8c47a' }),
  draft: Object.freeze({ id: 'draft', label: '초안', en: 'DRAFT', color: '#9fb4d8' }),
  simulation: Object.freeze({ id: 'simulation', label: '가상 기록', en: 'SIMULATED', color: '#7fd3d8' }),
  /* 수동 스냅샷 — 관찰 기록(비정본). 정본 연표(canon)와 통계·필터를 분리한다. */
  user_snapshot: Object.freeze({ id: 'user_snapshot', label: '관찰 기록 · 비정본', en: 'USER SNAPSHOT · NON-CANON', color: '#b9a8e6' })
});

export const EVENT_KINDS = Object.freeze({
  /* 수동 '현재 장면 봉인' — 사건 버스(DOT #1038) 밖의 관찰 기록 */
  observation: Object.freeze({ id: 'observation', label: '관찰 기록', glyph: '📷', accent: '#c9b8ff', eventBus: '사용자 관찰 기록 · 비정본(사건 버스 아님)' }),
  sortie: Object.freeze({ id: 'sortie', label: '출격', glyph: '⚔', accent: '#ffb45c', eventBus: 'DOT #1038' }),
  oath: Object.freeze({ id: 'oath', label: '맹세', glyph: '✦', accent: '#ffd98a', eventBus: 'DOT #1038' }),
  council_vote: Object.freeze({ id: 'council_vote', label: '의회 표결', glyph: '⚖', accent: '#9fc6ff', eventBus: 'DOT #1038' }),
  maintenance_complete: Object.freeze({ id: 'maintenance_complete', label: '정비 완료', glyph: '✚', accent: '#bcd4f2', eventBus: 'DOT #1038' }),
  resonance_threshold: Object.freeze({ id: 'resonance_threshold', label: '공명 임계점', glyph: '◈', accent: '#ff8f5c', eventBus: 'DOT #1038' })
});
export const EVENT_KIND_IDS = Object.freeze(Object.keys(EVENT_KINDS));

/* ── 유틸 ─────────────────────────────────────────────────────────────── */
function esc(s) {
  return String(s == null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
}
function hashStr(s) {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}
function pad2(n) { return n < 10 ? '0' + n : '' + n; }
function stripBrackets(s) { return String(s || '').replace(/[〈〉<>«»\[\]()·\s]/g, ''); }
function hasBatchim(word) {
  const s = stripBrackets(word); if (!s) return false;
  const c = s.charCodeAt(s.length - 1);
  if (c >= 0xAC00 && c <= 0xD7A3) return ((c - 0xAC00) % 28) !== 0;
  return false;
}
/** 한국어 조사 선택 — josa('카이로스', '은는') → '카이로스는' */
export function josa(word, pair) {
  const w = String(word == null ? '' : word);
  return w + (hasBatchim(w) ? pair[0] : pair[1]);
}
export function formatRealDate(iso) {
  const d = new Date(iso);
  if (isNaN(d.getTime())) return String(iso || '—');
  const k = new Date(d.getTime() + 9 * 3600 * 1000);
  return k.getUTCFullYear() + '-' + pad2(k.getUTCMonth() + 1) + '-' + pad2(k.getUTCDate()) + ' ' +
    pad2(k.getUTCHours()) + ':' + pad2(k.getUTCMinutes()) + ' KST';
}
function cleanName(v, fallback) {
  if (v == null) return fallback;
  if (typeof v === 'string') return v;
  return v.nameKo || v.name || fallback;
}
function normalizeRef(v, fallback) {
  if (v == null) return fallback ? { id: fallback.toLowerCase().replace(/\s+/g, '-'), nameKo: fallback } : null;
  if (typeof v === 'string') return { id: v, nameKo: v };
  return { id: v.id || (v.nameKo || '').toLowerCase(), nameKo: v.nameKo || v.name || v.id || '—', role: v.role };
}

/* ── 3줄 문학적 서사 템플릿 ─────────────────────────────────────────────── */
export const NARRATIVE_TEMPLATES = Object.freeze({
  observation: [
    [
      '{era}, {place}에 빛이 내려앉았다.',
      '{place}의 공기가 조용히 빛을 머금었다.',
      '{era}, {place} 위로 하루가 조용히 접혔다.'
    ],
    [
      '{actorTopic} {place}의 빛 속에 서 있었다.',
      '{machineTopic} 조용히 숨을 쉬며 곁을 지켰다.',
      '{machine}의 그림자가 {place}에 드리웠다.'
    ],
    [
      '아무 일도 없었지만, 이 순간은 여기 있었다.',
      '기록되지 않은 하루도 빛의 온도만큼 남는다.',
      '정본 연표는 그대로 — 신의 눈이 본 대로다.'
    ]
  ],
  sortie: [
    [
      '{era}, {place}의 공기는 이슬처럼 식어 있었다.',
      '{era}의 새벽, {place}의 천창에서 떨어지는 빛은 아직 꿈속이었다.',
      '{place}의 문이 열리고, {era}의 바람이 처음으로 안쪽을 불어왔다.'
    ],
    [
      '{actorTopic} 말없이 조종석에 올라 {machineObj} 깨웠다.',
      '{actorSubj} 서약의 무게를 두 손에 쥐고 {machineObj} 향해 걸었다.',
      '{machineTopic} 오래 잠들어 있던 심장을 한 번, 크게 두드렸다.'
    ],
    [
      '문이 닫히는 소리와 함께, 별의 기록은 새 장을 넘겼다.',
      '발진등이 켜지자 {place}의 그림자가 뒤로 물러났다.',
      '아무도 그 귀환을 약속하지 않았지만, 기체는 이미 별을 향해 있었다.'
    ]
  ],
  oath: [
    [
      '{place}의 촛불이 {era}의 어둠을 얇게 깎아냈다.',
      '{era}, {place}에는 서약의 숨결만 남아 있었다.',
      '{actorSubj} {place}의 가장 깊은 곳에서 무릎을 꿇었다.'
    ],
    [
      '{actorTopic} {machine}의 손등에 이마를 대고 조용히 맹세를 읊었다.',
      '{machineTopic} 오래된 흉터를 드러낸 채 주인의 목소리를 기다렸다.',
      '{actorSubj} 별의 신부의 이름을 부르며 {machineObj} 자기 곁에 두었다.'
    ],
    [
      '그 말은 계약서가 아니라, 기체의 심장에 새겨진 온도가 되었다.',
      '촛불이 흔들릴 때마다 맹세의 문장이 한 겹씩 단단해졌다.',
      '그날의 온기는 훗날 누군가의 연대기에 첫 앰버빛으로 남았다.'
    ]
  ],
  council_vote: [
    [
      '{era}, {place}의 원형 의석이 숨을 죽였다.',
      '{place}의 대리석 벽에 {era}의 긴장이 얇게 서렸다.',
      '의장의 망치가 내려놓인 뒤, {place}에는 펜 끝 소리만 남았다.'
    ],
    [
      '{actorTopic} 이름이 불리는 순간 한 번도 흔들리지 않고 손을 들었다.',
      '{actorSubj} 표를 던지기 전, 잠시 {machineObj} 바라보았다.',
      '찬반이 갈린 끝에 {actorTopic} 마지막 한 표를 남겼다.'
    ],
    [
      '결과가 선포되자, {place}의 공기가 이전과 다른 밀도로 가라앉았다.',
      '그 표는 숫자가 아니라, 앞으로 다가올 계절의 방향이 되었다.',
      '의회는 침묵했고, 성단의 궤도는 아주 미세하게 기울었다.'
    ]
  ],
  maintenance_complete: [
    [
      '{place}의 작업등이 {era}의 밤을 하얗게 데웠다.',
      '{era}, {machine}의 외피는 마지막 그을음을 벗어내고 있었다.',
      '{place}에는 아직 따뜻한 금속 냄새와 기름의 향이 맴돌았다.'
    ],
    [
      '{actorTopic} 도자기 외피의 유약을 천으로 한 번 더 닦아냈다.',
      '정비사 {actorTopic} 샴페인 골드 트림의 스크래치를 손끝으로 확인했다.',
      '{machineTopic} 오랜 출격의 흔적을 서서히 내려놓았다.'
    ],
    [
      '광택이 돌아온 외피에 {place}의 불빛이 고요히 번졌다.',
      '다시 별을 향할 준비가 되었다 — 적어도 오늘 밤만은 온전하게.',
      '연대기는 그 복원을 ‘작은 부활’이라 조용히 적어 두었다.'
    ]
  ],
  resonance_threshold: [
    [
      '{era}, {machine}의 심장에서 공명 수치가 {resonance}를 넘어섰다.',
      '{place}의 공기가 떨리기 시작했다. {era}의 첫 번째 맥박이었다.',
      '계기판의 숫자가 {resonance}에서 멈추지 않고 치솟았다.'
    ],
    [
      '{actorTopic} 숨을 참은 채 {machine}의 앰버빛을 바라보았다.',
      '{actorSubj} 별의 신부의 손을 놓지 않은 채 공명의 파도를 견뎌냈다.',
      '{machineTopic} 오래 닫혀 있던 문을 스스로 열기 시작했다.'
    ],
    [
      '임계점을 넘은 빛은 경고가 아니라, 대답이었다.',
      '그 순간 {place}의 모든 그림자가 앰버색으로 물들었다.',
      '성단은 이 맥박을 오래 기억할 것이다 — 두 번째 맥박의 시작으로.'
    ]
  ]
});

function narrativeContext(ev) {
  const actor = cleanName(ev.actors && ev.actors[0], '별의 기사');
  const machine = cleanName(ev.machine, '〈황금의 그림자〉');
  const place = cleanName(ev.place, '아우렐리온 원형 사일로');
  const era = ev.inWorldEra || '신력 452년';
  const r = ev.resonance != null ? Math.round(ev.resonance) : RESONANCE_THRESHOLD;
  return {
    era, place, machine, actor, resonance: String(r),
    actorTopic: josa(actor, '은는'), actorSubj: josa(actor, '이가'), actorObj: josa(actor, '을를'),
    machineTopic: josa(machine, '은는'), machineSubj: josa(machine, '이가'), machineObj: josa(machine, '을를')
  };
}
function fillTemplate(tpl, c) {
  return tpl.replace(/\{(\w+)\}/g, (m, k) => (k in c ? c[k] : m));
}
/** 3줄 문학적 서사 — 이벤트의 kind · 배역 · 가변 해시로 결정적 변주. */
export function composeNarrative(event) {
  const kind = EVENT_KINDS[event && event.kind] ? event.kind : 'sortie';
  const pools = NARRATIVE_TEMPLATES[kind];
  const c = narrativeContext(event || {});
  const seedSrc = [kind, event && event.id, event && event.inWorldEra, c.actor, c.machine, c.place].join('|');
  const h = hashStr(seedSrc);
  return pools.map((pool, line) => fillTemplate(pool[Math.floor(h / Math.pow(3, line)) % pool.length], c));
}

/* ── 이벤트 스키마 (DOT #1027 계약) ─────────────────────────────────────── */
export function createEvent(input) {
  input = input || {};
  const kind = EVENT_KINDS[input.kind] ? input.kind : 'sortie';
  const meta = EVENT_KINDS[kind];
  const nowIso = new Date().toISOString();
  const id = input.id || ('chr-' + Date.now().toString(36) + '-' + Math.floor(Math.random() * 46656).toString(36));
  /* 출처 고정 사건 ID — 재생·재실행 중복 방지의 열쇠. 미지정 시 이벤트 id 로 고정한다. */
  const sourceId = (input.sourceId != null && String(input.sourceId).trim()) ? String(input.sourceId).trim() : id;
  const ev = {
    schemaVersion: CHRONICLE_SCHEMA_VERSION,
    id,
    sourceId,
    kind,
    kindLabel: meta.label,
    title: input.title || (meta.label + ' — ' + cleanName(input.machine || input.place, '아르카 성단')),
    /* DOT #1027 — 서사 시계와 현실 연대는 절대 한 칸에 섞지 않는다 */
    inWorldEra: input.inWorldEra != null ? String(input.inWorldEra) : (input.clock != null ? String(input.clock) : '신력 452년 · 1일차'),
    realWorldDate: input.realWorldDate != null ? String(input.realWorldDate) : nowIso,
    canonStatus: input.canonStatus && CANON_STATUS[input.canonStatus] ? input.canonStatus : 'canon',
    source: input.source || meta.eventBus,
    actors: Array.isArray(input.actors) ? input.actors.map((a) => normalizeRef(a, null)).filter(Boolean) : [],
    machine: normalizeRef(input.machine, null),
    place: normalizeRef(input.place, null),
    resonance: input.resonance != null ? Number(input.resonance) : null,
    thresholdCrossed: input.resonance != null ? Number(input.resonance) >= RESONANCE_THRESHOLD : (kind === 'resonance_threshold'),
    aging: input.aging ? { wear: Number(input.aging.wear) || 0, soot: Number(input.aging.soot) || 0 } : null,
    snapshot: input.snapshot && typeof input.snapshot.dataUrl === 'string' ? {
      dataUrl: input.snapshot.dataUrl, mime: input.snapshot.mime || 'image/webp',
      width: input.snapshot.width || 0, height: input.snapshot.height || 0,
      bytes: input.snapshot.bytes || 0, quality: input.snapshot.quality != null ? input.snapshot.quality : 0.8,
      fallback: !!input.snapshot.fallback
    } : null,
    narrative: Array.isArray(input.narrative) && input.narrative.length === 3 ? input.narrative.map(String) : null,
    tags: Array.isArray(input.tags) ? input.tags.map(String) : []
  };
  if (kind === 'resonance_threshold' && (ev.resonance == null || ev.resonance < RESONANCE_THRESHOLD)) {
    ev.resonance = Math.max(RESONANCE_THRESHOLD, ev.resonance == null ? 92 : ev.resonance);
    ev.thresholdCrossed = true;
  }
  if (!ev.narrative) ev.narrative = composeNarrative(ev);
  return ev;
}

/** 스키마 · DOT #1027 계약 검증. */
export function validateEvent(ev) {
  const errors = [];
  if (!ev || typeof ev !== 'object') return { ok: false, errors: ['event must be an object'] };
  if (ev.schemaVersion !== CHRONICLE_SCHEMA_VERSION) errors.push('schemaVersion mismatch');
  if (!EVENT_KINDS[ev.kind]) errors.push('unknown kind: ' + ev.kind);
  if (!ev.inWorldEra || typeof ev.inWorldEra !== 'string') errors.push('DOT #1027: inWorldEra(서사 시계) 누락');
  else if (/^20\d\d-\d\d-\d\d/.test(ev.inWorldEra)) errors.push('DOT #1027: inWorldEra 에 현실 날짜가 섞임');
  if (!ev.realWorldDate || typeof ev.realWorldDate !== 'string') errors.push('DOT #1027: realWorldDate(현실 연대) 누락');
  else if (isNaN(new Date(ev.realWorldDate).getTime())) errors.push('DOT #1027: realWorldDate 형식 오류');
  if (!CANON_STATUS[ev.canonStatus]) errors.push('canonStatus 는 canon | draft | simulation | user_snapshot');
  if (!ev.sourceId || typeof ev.sourceId !== 'string' || !ev.sourceId.trim()) errors.push('sourceId(출처 사건 ID) 누락');
  if (!Array.isArray(ev.narrative) || ev.narrative.length !== 3 || ev.narrative.some((l) => !l || typeof l !== 'string')) errors.push('narrative 는 3줄 문자열이어야 함');
  if (ev.snapshot && !(typeof ev.snapshot.dataUrl === 'string' && ev.snapshot.dataUrl.startsWith('data:image/'))) errors.push('snapshot.dataUrl 이 이미지 data URL 이 아님');
  if (ev.kind === 'resonance_threshold' && !(Number(ev.resonance) >= RESONANCE_THRESHOLD)) errors.push('resonance_threshold 는 resonance ≥ 85 필요');
  return { ok: errors.length === 0, errors };
}

/* ── 스냅샷 캡처 헬퍼 — 저용량 WebP (toDataURL('image/webp', 0.8)) ───────── */
export function captureSnapshot(source, opts = {}) {
  if (!source || typeof source.getContext !== 'function') throw new Error('captureSnapshot: canvas source required');
  if (typeof opts.render === 'function') opts.render(); /* WebGL 캔버스는 같은 태스크에서 렌더 직후 캡처해야 한다 */
  const sw = source.videoWidth || source.width, sh = source.videoHeight || source.height;
  if (!sw || !sh) throw new Error('captureSnapshot: empty canvas');
  const maxWidth = opts.maxWidth || 960;
  const maxBytes = opts.maxBytes || 160000;
  let quality = opts.quality != null ? opts.quality : 0.8;
  let mime = opts.mime || 'image/webp';
  let scale = Math.min(1, maxWidth / sw);
  let tries = 0, dataUrl = '', w = 0, h = 0, fallback = false;
  while (tries < 3) {
    w = Math.max(1, Math.round(sw * scale)); h = Math.max(1, Math.round(sh * scale));
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const g = c.getContext('2d'); g.drawImage(source, 0, 0, w, h);
    dataUrl = c.toDataURL(mime, quality);
    if (dataUrl.indexOf('data:' + mime) !== 0 && mime === 'image/webp') { mime = 'image/jpeg'; quality = 0.8; fallback = true; continue; }
    const bytes = Math.round((dataUrl.length - dataUrl.indexOf(',') - 1) * 3 / 4);
    if (bytes <= maxBytes || tries === 2) break;
    quality = Math.max(0.6, quality - 0.1); scale *= 0.82; tries++;
  }
  const bytes = Math.round((dataUrl.length - dataUrl.indexOf(',') - 1) * 3 / 4);
  return { dataUrl, mime, width: w, height: h, bytes, quality: +quality.toFixed(2), fallback };
}

/* ── localStorage 안전 저장소 ──────────────────────────────────────────── */
function safeLocalStorage() {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const k = '__arka_probe__'; window.localStorage.setItem(k, '1'); window.localStorage.removeItem(k);
      return window.localStorage;
    }
  } catch (e) { /* 사생활 보호 모드 · 쿼터 — 메모리 폴백 */ }
  return null;
}

export function createBookStore(opts = {}) {
  const key = opts.key || DEFAULT_BOOK_KEY;
  const maxEntries = opts.maxEntries || 24;
  const maxBytes = opts.maxBytes || 4200000;
  const storage = opts.storage !== undefined ? opts.storage : safeLocalStorage();
  let persistent = !!storage;
  const mem = { raw: null, list: [] };
  let lastSave = { ok: true, stripped: 0, dropped: 0, bytes: 0 };

  function read() {
    if (!persistent) return mem.list.slice();
    try {
      const raw = storage.getItem(key);
      if (!raw) return [];
      const arr = JSON.parse(raw);
      return Array.isArray(arr) ? arr : [];
    } catch (e) { return mem.list.slice(); }
  }
  function usageBytes(list) {
    try { return JSON.stringify(list).length; } catch (e) { return 0; }
  }
  function write(list) {
    if (list.length > maxEntries) list = list.slice(list.length - maxEntries);
    lastSave = { ok: true, stripped: 0, dropped: 0, bytes: usageBytes(list) };
    if (!persistent) { mem.list = list; return lastSave; }
    let attempt = list.slice();
    for (let guard = 0; guard < 14; guard++) {
      try {
        storage.setItem(key, JSON.stringify(attempt));
        mem.list = attempt;
        lastSave.bytes = usageBytes(attempt);
        return lastSave;
      } catch (e) {
        if (guard < 6 && attempt.some((x) => x.snapshot)) {
          /* ① 오래된 스냅샷 이미지부터 텍스트만 남기고 벗긴다 */
          for (let i = 0; i < attempt.length; i++) {
            if (attempt[i].snapshot) { attempt[i] = Object.assign({}, attempt[i], { snapshot: null, snapshotStripped: true }); lastSave.stripped++; break; }
          }
        } else if (attempt.length > 1) {
          /* ② 그래도 안 되면 가장 오래된 장을 덜어낸다 */
          attempt = attempt.slice(1); lastSave.dropped++;
        } else {
          /* ③ 완전 불가 — 메모리 저장소로만 유지 */
          persistent = false; mem.list = list; lastSave.ok = false; lastSave.bytes = usageBytes(list);
          return lastSave;
        }
      }
    }
    persistent = false; mem.list = list; lastSave.ok = false;
    return lastSave;
  }

  return {
    key, maxEntries, maxBytes,
    isPersistent() { return persistent; },
    count() { return read().length; },
    list() { return read().map((e) => JSON.parse(JSON.stringify(e))); },
    get(id) { return read().find((e) => e.id === id) || null; },
    findBySourceId(sourceId) { return read().find((e) => e.sourceId && e.sourceId === sourceId) || null; },
    /* 정본 연표(canon)와 관찰 기록(user_snapshot)·가상 사건(simulation) 통계 분리 */
    stats() {
      const list = read();
      const byCanon = {}, byKind = {};
      let canon = 0, observation = 0, simulation = 0, draft = 0;
      for (const e of list) {
        const cs = e.canonStatus || 'unknown'; byCanon[cs] = (byCanon[cs] || 0) + 1;
        const k = e.kind || 'unknown'; byKind[k] = (byKind[k] || 0) + 1;
        if (cs === 'canon') canon++;
        else if (cs === 'user_snapshot') observation++;
        else if (cs === 'simulation') simulation++;
        else if (cs === 'draft') draft++;
      }
      return { count: list.length, canon, observation, simulation, draft, event: simulation + draft, byCanon, byKind };
    },
    usageBytes() { return usageBytes(read()); },
    add(inputEvent) {
      const ev = inputEvent && inputEvent.schemaVersion === CHRONICLE_SCHEMA_VERSION && Array.isArray(inputEvent.narrative) ? inputEvent : createEvent(inputEvent);
      const v = validateEvent(ev);
      if (!v.ok) throw new Error('chronicle_book: invalid event — ' + v.errors.join('; '));
      const list = read();
      /* 고유 sourceId 중복 방지 — 같은 사건의 재생·재실행은 기존 장을 돌려주고 새로 쓰지 않는다. */
      const prior = ev.sourceId ? list.find((x) => x.sourceId && x.sourceId === ev.sourceId) : null;
      if (prior) {
        lastSave = { ok: true, stripped: 0, dropped: 0, bytes: usageBytes(list) };
        return { event: JSON.parse(JSON.stringify(prior)), save: Object.assign({}, lastSave), duplicate: true };
      }
      const next = list.filter((x) => x.id !== ev.id);
      next.push(ev);
      while (next.length > maxEntries) next.shift();
      const res = write(next);
      return { event: JSON.parse(JSON.stringify(ev)), save: res, duplicate: false };
    },
    remove(id) { const list = read().filter((x) => x.id !== id); return write(list); },
    clear() { return write([]); },
    lastSave() { return Object.assign({}, lastSave); }
  };
}

/* ── 페이지네이션 UI (만화책 화집) ──────────────────────────────────────── */
const BOOK_STYLE_ID = 'arkabk-style';
const BOOK_CSS = `
.arkabk{--bk-accent:#e8c47a;--bk-bg:#0b0d14;--bk-card:#12151f;--bk-line:#2a3040;--bk-txt:#efe9dc;--bk-dim:#9aa4b8;
  position:relative;font-family:"Noto Sans KR","Apple SD Gothic Neo","Malgun Gothic",system-ui,sans-serif;color:var(--bk-txt);
  background:radial-gradient(120% 140% at 50% 0%,#151a28 0%,var(--bk-bg) 62%);border:1px solid var(--bk-line);border-radius:18px;
  padding:14px;outline:none;user-select:none;-webkit-user-select:none;box-sizing:border-box}
.arkabk *{box-sizing:border-box}
.arkabk:focus-visible{box-shadow:0 0 0 2px var(--bk-accent)}
.arkabk-book{display:grid;grid-template-columns:minmax(0,1.18fr) minmax(0,1fr);gap:0;border-radius:12px;overflow:hidden;
  background:linear-gradient(90deg,#0e1119 0%,#0c0f17 49.4%,#1b1a16 49.6%,#151515 50%,#191713 50.4%,#121319 50.6%,#10121a 100%);
  border:1px solid var(--bk-line);min-height:300px}
.arkabk-page{position:relative;padding:16px 18px;display:flex;flex-direction:column;min-width:0}
.arkabk-page-left{padding:14px;justify-content:center;align-items:center;background:radial-gradient(90% 90% at 50% 45%,rgba(232,196,122,.07),transparent 70%)}
.arkabk-figure{width:100%;aspect-ratio:16/9;border-radius:8px;overflow:hidden;border:1px solid rgba(232,196,122,.32);
  box-shadow:0 10px 30px rgba(0,0,0,.5),inset 0 0 0 1px rgba(255,255,255,.04);background:#070910;display:flex;align-items:center;justify-content:center;position:relative}
.arkabk-figure img{width:100%;height:100%;object-fit:cover;display:block}
.arkabk-figure .arkabk-glyph{font-size:74px;color:var(--bk-accent);text-shadow:0 0 28px rgba(232,196,122,.55);opacity:.9}
.arkabk-figure .arkabk-snapmeta{position:absolute;right:8px;bottom:7px;font-size:10px;letter-spacing:.06em;color:#cfd6e6;background:rgba(4,6,12,.66);border:1px solid rgba(255,255,255,.12);border-radius:99px;padding:2px 8px}
.arkabk-caption{margin-top:9px;font-size:11px;color:var(--bk-dim);letter-spacing:.02em;text-align:center}
.arkabk-page-right{background:linear-gradient(180deg,rgba(255,246,228,.035),rgba(255,246,228,0) 34%);gap:8px}
.arkabk-top{display:flex;align-items:center;justify-content:space-between;gap:8px}
.arkabk-kind{display:inline-flex;align-items:center;gap:6px;font-size:12px;font-weight:700;letter-spacing:.06em;color:var(--bk-accent)}
.arkabk-kind i{font-style:normal;font-size:14px}
.arkabk-canon{font-size:10px;font-weight:700;letter-spacing:.1em;border-radius:99px;padding:2px 9px;border:1px solid currentColor;opacity:.95}
.arkabk-canon.canon{color:#e8c47a}.arkabk-canon.draft{color:#9fb4d8}.arkabk-canon.simulation{color:#7fd3d8}.arkabk-canon.user_snapshot{color:#b9a8e6}
.arkabk-title{margin:2px 0 0;font-size:clamp(17px,2.1vw,22px);line-height:1.28;font-weight:800;letter-spacing:-.01em;font-family:"Noto Serif KR","Nanum Myeongjo","Batang",serif}
.arkabk-lines{list-style:none;margin:6px 0 4px;padding:0;display:flex;flex-direction:column;gap:7px;flex:1}
.arkabk-lines li{position:relative;padding-left:16px;font-size:clamp(12.5px,1.35vw,14.5px);line-height:1.62;color:#e6e0d2;font-family:"Noto Serif KR","Nanum Myeongjo",serif}
.arkabk-lines li:before{content:"";position:absolute;left:2px;top:.62em;width:6px;height:6px;border-radius:50%;background:var(--bk-accent);opacity:.75;box-shadow:0 0 8px rgba(232,196,122,.6)}
.arkabk-tags{display:flex;flex-wrap:wrap;gap:6px;margin-top:2px}
.arkabk-tag{display:flex;flex-direction:column;gap:1px;padding:5px 9px;border-radius:8px;background:rgba(8,10,16,.7);border:1px solid var(--bk-line);min-width:0}
.arkabk-tag i{font-style:normal;font-size:9.5px;letter-spacing:.1em;color:var(--bk-dim)}
.arkabk-tag b{font-size:11.5px;font-weight:600;color:#f2ecdf;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:100%}
.arkabk-tag.era{border-color:rgba(232,196,122,.4)}.arkabk-tag.era b{color:#f4d79a}
.arkabk-tag.real{border-color:rgba(159,198,255,.35)}.arkabk-tag.real b{color:#cfe0ff}
.arkabk-aging{font-size:10.5px;color:var(--bk-dim);letter-spacing:.03em}
.arkabk-foot{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-top:6px;padding-top:10px;border-top:1px dashed rgba(232,196,122,.25)}
.arkabk-nav{appearance:none;border:1px solid rgba(232,196,122,.4);background:rgba(232,196,122,.08);color:#f4d79a;font-weight:700;font-size:12.5px;padding:7px 13px;border-radius:9px;cursor:pointer;transition:background .15s,transform .1s}
.arkabk-nav:hover:not(:disabled){background:rgba(232,196,122,.2)}
.arkabk-nav:active:not(:disabled){transform:translateY(1px)}
.arkabk-nav:disabled{opacity:.32;cursor:default}
.arkabk-count{font-variant-numeric:tabular-nums;font-size:12.5px;letter-spacing:.12em;color:#d9cfb8}
.arkabk-ribbon{display:flex;gap:6px;overflow-x:auto;padding:10px 2px 2px;scrollbar-width:thin}
.arkabk-tab{flex:0 0 auto;appearance:none;border:1px solid var(--bk-line);background:#0d1018;color:#aab3c6;font-size:11px;font-weight:600;padding:5px 10px;border-radius:99px;cursor:pointer;display:inline-flex;align-items:center;gap:5px}
.arkabk-tab.on{border-color:var(--bk-accent);color:#1a1408;background:var(--bk-accent)}
.arkabk-empty{padding:26px 18px;text-align:center}
.arkabk-empty .arkabk-cover{font-size:52px;color:var(--bk-accent);text-shadow:0 0 30px rgba(232,196,122,.5)}
.arkabk-empty h3{margin:8px 0 6px;font-size:19px;font-family:"Noto Serif KR",serif}
.arkabk-empty p{margin:0;font-size:12.5px;color:var(--bk-dim);line-height:1.6}
@media (max-width:720px){
  .arkabk-book{grid-template-columns:1fr;background:linear-gradient(180deg,#0e1119 0%,#12131a 50%,#191713 100%)}
  .arkabk-page-right{padding-top:6px}
  .arkabk-foot{padding-bottom:2px}
}
`;
export function injectBookStyles(doc) {
  const d = doc || (typeof document !== 'undefined' ? document : null);
  if (!d || d.getElementById(BOOK_STYLE_ID)) return;
  const st = d.createElement('style'); st.id = BOOK_STYLE_ID; st.textContent = BOOK_CSS;
  (d.head || d.documentElement).appendChild(st);
}

export function mountChronicleBook(opts = {}) {
  const doc = (opts.container && opts.container.ownerDocument) || (typeof document !== 'undefined' ? document : null);
  if (!doc) throw new Error('mountChronicleBook: document unavailable');
  const root = typeof opts.container === 'string' ? doc.querySelector(opts.container) : opts.container;
  if (!root) throw new Error('mountChronicleBook: container not found');
  injectBookStyles(doc);
  const store = opts.store || createBookStore({ key: opts.key });
  const accent = opts.accent || '#e8c47a';
  let index = 0; let destroyed = false;

  root.innerHTML = '<div class="arkabk" tabindex="0" role="region" aria-label="만화책 연대기 — 페이지를 넘겨 감상"></div>';
  const shell = root.querySelector('.arkabk');
  shell.style.setProperty('--bk-accent', accent);

  function list() { return store.list(); }
  function clampIndex(n, count) { return count <= 0 ? 0 : Math.max(0, Math.min(count - 1, n)); }

  function pageHtml(ev, i, count) {
    const kind = EVENT_KINDS[ev.kind] || EVENT_KINDS.sortie;
    const canon = CANON_STATUS[ev.canonStatus] || CANON_STATUS.canon;
    const snap = ev.snapshot;
    const isObservation = ev.canonStatus === 'user_snapshot' || ev.kind === 'observation';
    const caption = isObservation
      ? esc(ev.source || kind.eventBus) + ' · ' + esc(ev.id) + (ev.sourceId ? ' · ' + esc(ev.sourceId) : '')
      : esc(ev.source || kind.eventBus) + ' 이벤트 버스 봉인 · ' + esc(ev.id) + (ev.sourceId ? ' · ' + esc(ev.sourceId) : '');
    const fig = snap
      ? '<figure class="arkabk-figure"><img src="' + esc(snap.dataUrl) + '" alt="' + esc(ev.title) + ' 봉인 스냅샷">' +
        '<span class="arkabk-snapmeta">' + esc((snap.mime || 'image/webp').replace('image/', '').toUpperCase()) + ' · ' + esc(snap.width) + '×' + esc(snap.height) + ' · ' + Math.max(1, Math.round((snap.bytes || 0) / 1024)) + 'KB</span></figure>'
      : '<figure class="arkabk-figure"><span class="arkabk-glyph">' + kind.glyph + '</span><span class="arkabk-snapmeta">스냅샷 없음 · 서사 카드</span></figure>';
    const actors = (ev.actors || []).map((a) => a.nameKo).filter(Boolean).join(' · ') || '—';
    const aging = ev.aging ? '<div class="arkabk-aging">시간의 흔적 — 마모 ' + Math.round((ev.aging.wear || 0) * 100) + '% · 그을음 ' + Math.round((ev.aging.soot || 0) * 100) + '%</div>' : '';
    return '' +
      '<div class="arkabk-book">' +
        '<div class="arkabk-page arkabk-page-left">' + fig +
          '<figcaption class="arkabk-caption">' + caption + '</figcaption>' +
        '</div>' +
        '<div class="arkabk-page arkabk-page-right">' +
          '<div class="arkabk-top"><span class="arkabk-kind"><i>' + kind.glyph + '</i>' + esc(kind.label) + '</span>' +
          '<span class="arkabk-canon ' + esc(ev.canonStatus) + '">' + esc(canon.label) + ' · ' + esc(canon.en) + '</span></div>' +
          '<h3 class="arkabk-title">' + esc(ev.title) + '</h3>' +
          '<ol class="arkabk-lines">' + (ev.narrative || []).map((l) => '<li>' + esc(l) + '</li>').join('') + '</ol>' +
          '<div class="arkabk-tags">' +
            '<span class="arkabk-tag era"><i>서사 시계 · IN-WORLD ERA</i><b>' + esc(ev.inWorldEra) + '</b></span>' +
            '<span class="arkabk-tag real"><i>현실 연대 · REAL DATE</i><b>' + esc(formatRealDate(ev.realWorldDate)) + '</b></span>' +
            (isObservation ? '' : '<span class="arkabk-tag"><i>배역</i><b>' + esc(actors) + '</b></span>') +
          '</div>' + aging +
          '<div class="arkabk-foot">' +
            '<button type="button" class="arkabk-nav" data-arkabk-prev aria-label="이전 장"' + (i <= 0 ? ' disabled' : '') + '>‹ 이전</button>' +
            '<span class="arkabk-count" aria-live="polite">' + pad2(i + 1) + ' / ' + pad2(count) + '</span>' +
            '<button type="button" class="arkabk-nav" data-arkabk-next aria-label="다음 장"' + (i >= count - 1 ? ' disabled' : '') + '>다음 ›</button>' +
          '</div>' +
        '</div>' +
      '</div>';
  }
  function ribbonHtml(all, curId) {
    if (!all.length) return '';
    return '<div class="arkabk-ribbon" role="tablist" aria-label="연대기 장 목차">' + all.map((e, i) => {
      const kind = EVENT_KINDS[e.kind] || EVENT_KINDS.sortie;
      return '<button type="button" role="tab" aria-selected="' + (e.id === curId) + '" class="arkabk-tab' + (e.id === curId ? ' on' : '') + '" data-arkabk-tab="' + i + '">' + kind.glyph + ' ' + esc(String(i + 1).padStart(2, '0')) + ' ' + esc(e.kindLabel || kind.label) + '</button>';
    }).join('') + '</div>';
  }
  function render() {
    if (destroyed) return;
    const all = list();
    if (!all.length) {
      shell.innerHTML = '<div class="arkabk-empty"><div class="arkabk-cover">📖</div>' +
        '<h3>아직 펼쳐지지 않은 첫 장</h3>' +
        '<p>기록 버튼을 눌러 오늘의 출격 · 맹세 · 표결 · 정비 · 공명을 봉인하면,<br>이곳에 한 권의 화집처럼 페이지가 쌓입니다.</p></div>';
      shell.dataset.count = '0'; shell.dataset.page = '0';
      if (typeof opts.onPage === 'function') opts.onPage({ index: 0, count: 0, eventId: null });
      return;
    }
    index = clampIndex(index, all.length);
    const ev = all[index];
    shell.innerHTML = pageHtml(ev, index, all.length) + ribbonHtml(all, ev.id);
    shell.dataset.count = String(all.length); shell.dataset.page = String(index + 1); shell.dataset.eventId = ev.id;
    if (typeof opts.onPage === 'function') opts.onPage({ index, count: all.length, eventId: ev.id });
  }
  function goTo(i) { const all = list(); index = clampIndex(Number(i) || 0, all.length); render(); return getPage(); }
  function next() { return goTo(index + 1); }
  function prev() { return goTo(index - 1); }
  function getPage() { const all = list(); return { index, count: all.length, eventId: all[index] ? all[index].id : null }; }
  function add(inputEvent) {
    const res = store.add(inputEvent);
    index = store.count() - 1; render(); return res;
  }
  function refresh() { render(); return getPage(); }
  function destroy() { destroyed = true; root.innerHTML = ''; }

  function onClick(e) {
    const t = e.target && e.target.closest ? e.target.closest('[data-arkabk-prev],[data-arkabk-next],[data-arkabk-tab]') : null;
    if (!t) return;
    if (t.hasAttribute('data-arkabk-prev')) prev();
    else if (t.hasAttribute('data-arkabk-next')) next();
    else if (t.hasAttribute('data-arkabk-tab')) goTo(parseInt(t.getAttribute('data-arkabk-tab'), 10));
  }
  function onKey(e) {
    if (e.key === 'ArrowLeft') { prev(); e.preventDefault(); }
    else if (e.key === 'ArrowRight') { next(); e.preventDefault(); }
  }
  let downX = null, downT = 0;
  function onDown(e) { if (e.pointerType === 'mouse') return; downX = e.clientX; downT = Date.now(); }
  function onUp(e) {
    if (downX == null) return;
    const dx = e.clientX - downX; const dt = Date.now() - downT; downX = null;
    if (dt < 600 && Math.abs(dx) > 40) { if (dx < 0) next(); else prev(); }
  }
  shell.addEventListener('click', onClick);
  shell.addEventListener('keydown', onKey);
  shell.addEventListener('pointerdown', onDown);
  shell.addEventListener('pointerup', onUp);

  render();
  return {
    root, shell, store, render, goTo, next, prev, add, refresh, getPage, destroy,
    count: () => store.count(),
    onKey
  };
}

/* ── 샌드박스/데모용 샘플 이벤트 빌더 ───────────────────────────────────── */
export const SAMPLE_CAST = Object.freeze({
  kairos: { id: 'kairos', nameKo: '카이로스', role: '별의 기사' },
  serena: { id: 'serena', nameKo: '세레나', role: '별의 신부' },
  lucian: { id: 'lucian', nameKo: '루시안', role: '새벽의 기사' },
  lumia: { id: 'lumia', nameKo: '루미아', role: '별의 신부' }
});
export const SAMPLE_MACHINES = Object.freeze({
  goldenShadow: { id: 'golden-shadow', nameKo: '〈황금의 그림자〉' },
  silverDawn: { id: 'silver-dawn', nameKo: '〈백은의 새벽〉' },
  imperialGuard: { id: 'imperial-guard', nameKo: '〈황제 근위〉' }
});
export const SAMPLE_PLACES = Object.freeze({
  aurelion: { id: 'aurelion-silo', nameKo: '아우렐리온 원형 사일로' },
  selene: { id: 'selene-dock', nameKo: '셀레네 수면 도크' },
  arcadia: { id: 'arcadia-court', nameKo: '아르카디아 궁정 의회장' },
  carcados: { id: 'carcados-forge', nameKo: '카르카도스 공방' }
});
let sampleSeq = 0;
/** 데모 · 검증용 표준 샘플 — 실제 기록은 createEvent({...}) 로 DOT #1038 버스에서 만든다. */
export function createSampleEvent(kind, opts = {}) {
  const k = EVENT_KINDS[kind] ? kind : 'sortie';
  const i = opts.index != null ? opts.index : sampleSeq++;
  const day = opts.day != null ? opts.day : 3 + i;
  const map = {
    observation: { actor: SAMPLE_CAST.serena, machine: SAMPLE_MACHINES.goldenShadow, place: SAMPLE_PLACES.aurelion, title: '관찰 기록 — 아우렐리온 사일로의 새벽', canon: 'user_snapshot', resonance: null, age: null },
    sortie: { actor: SAMPLE_CAST.kairos, machine: SAMPLE_MACHINES.goldenShadow, place: SAMPLE_PLACES.aurelion, title: '제1화 — 침묵의 성소, 두 번째 맥박', canon: 'canon', resonance: 62, age: { wear: 0.28, soot: 0.22 } },
    oath: { actor: SAMPLE_CAST.serena, machine: SAMPLE_MACHINES.goldenShadow, place: SAMPLE_PLACES.arcadia, title: '별의 신부 세레나의 서약', canon: 'canon', resonance: 71, age: null },
    council_vote: { actor: SAMPLE_CAST.serena, machine: SAMPLE_MACHINES.silverDawn, place: SAMPLE_PLACES.arcadia, title: '의회 표결 — 새벽의 문', canon: 'canon', resonance: 50, age: null },
    maintenance_complete: { actor: SAMPLE_CAST.kairos, machine: SAMPLE_MACHINES.goldenShadow, place: SAMPLE_PLACES.aurelion, title: '1호기 정비 완료 — 유약 광택 복원', canon: 'canon', resonance: 0, age: { wear: 0.02, soot: 0.0 } },
    resonance_threshold: { actor: SAMPLE_CAST.kairos, machine: SAMPLE_MACHINES.goldenShadow, place: SAMPLE_PLACES.aurelion, title: '공명 임계점 돌파 — 앰버 맥박', canon: 'canon', resonance: 92, age: { wear: 0.5, soot: 0.42 } }
  }[k];
  const realBase = opts.realWorldDate || new Date(Date.UTC(2027, 0, 2, 0, 30 + i * 47)).toISOString();
  return createEvent({
    id: opts.id || ('sample-' + k + '-' + i),
    sourceId: opts.sourceId || ('sample-source-' + k + '-' + i),
    kind: k,
    title: opts.title || map.title,
    inWorldEra: opts.inWorldEra || ('신력 452년 · ' + day + '일차'),
    realWorldDate: realBase,
    canonStatus: opts.canonStatus || map.canon,
    actors: opts.actors || [map.actor],
    machine: opts.machine || map.machine,
    place: opts.place || map.place,
    resonance: opts.resonance != null ? opts.resonance : map.resonance,
    aging: opts.aging !== undefined ? opts.aging : map.age,
    snapshot: opts.snapshot || null,
    tags: opts.tags || []
  });
}

export default {
  createEvent, validateEvent, composeNarrative, captureSnapshot, createBookStore, mountChronicleBook,
  injectBookStyles, createSampleEvent, formatRealDate, josa,
  EVENT_KINDS, CANON_STATUS, NARRATIVE_TEMPLATES, RESONANCE_THRESHOLD, CHRONICLE_SCHEMA_VERSION, DEFAULT_BOOK_KEY
};
