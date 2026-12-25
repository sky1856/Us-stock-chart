// BBB10: 1막 클리어 엔딩 크레딧/2막 예고 브릿지 대사 & 통계 요약 팩.
// 순수 데이터/계획 함수. DOM/Math.random 없음. 숫자는 테스트 가설이며 본편 통합 전 검증 필요.
export const VERIFICATION_LEVELS = Object.freeze({
  MODULE: 'module_qa_only',
  INTEGRATION: 'main_integration_unverified',
  DEVICE: 'real_device_unverified',
});
export const ACT1_BOSS_ID = 'blood_lord';
export const ACT1_COMPLETION_RECORD = 'boss_defeat:blood_lord';
export const ACT2_ID = 'act2_harbor';

const freezeDeep = (v) => {
  if (v && typeof v === 'object') { for (const k of Object.keys(v)) freezeDeep(v[k]); Object.freeze(v); }
  return v;
};

export const CREDITS = freezeDeep([
  { id: 'credit_story', roleKo: '이야기', namesKo: ['잿빛 성문 제작진'] },
  { id: 'credit_world', roleKo: '세계와 마을', namesKo: ['아르덴 설계실'] },
  { id: 'credit_combat', roleKo: '전투와 보스', namesKo: ['카타콤 조율실'] },
  { id: 'credit_art', roleKo: '미술과 연출', namesKo: ['다크초코 엔진 팀'] },
  { id: 'credit_sound', roleKo: '음악과 효과음', namesKo: ['마을 종소리 공방'] },
  { id: 'credit_qa', roleKo: '검수와 균형', namesKo: ['닷 검수실'] },
  { id: 'credit_player', roleKo: '플레이', namesKo: ['당신'] },
]);

export const BRIDGE_LINES = freezeDeep([
  { id: 'bridge_01', speakerKo: '초코 여신', textKo: '피의 군주는 쓰러졌지만, 잿빛은 아직 가라앉지 않았어요.' },
  { id: 'bridge_02', speakerKo: '대장장이', textKo: '항구에서 온 배가 이상한 소문을 싣고 왔네.' },
  { id: 'bridge_03', speakerKo: '여관주인', textKo: '바다 건너 성당의 종이 밤마다 거꾸로 울린대요.' },
  { id: 'bridge_04', speakerKo: '경비병', textKo: '2막의 길은 항구에서 열립니다. 준비를 마치고 오십시오.' },
  { id: 'bridge_05', speakerKo: '초코 여신', textKo: '다음 여정에서 다시 만나요, 용사님.' },
]);

// 통계 정의: key, 한글 라벨, 상한, 단위. 입력은 이 키만 허용.
export const STAT_DEFS = freezeDeep([
  { key: 'playTimeSec', labelKo: '플레이 시간', unitKo: '초', max: 3600000 },
  { key: 'level', labelKo: '도달 레벨', unitKo: '레벨', max: 99 },
  { key: 'kills', labelKo: '처치한 적', unitKo: '마리', max: 1000000 },
  { key: 'eliteKills', labelKo: '처치한 정예', unitKo: '마리', max: 100000 },
  { key: 'deaths', labelKo: '쓰러진 횟수', unitKo: '회', max: 100000 },
  { key: 'questsCompleted', labelKo: '완료한 의뢰', unitKo: '건', max: 10000 },
  { key: 'collectiblesFound', labelKo: '찾은 수집품', unitKo: '개', max: 15 },
  { key: 'silverEarned', labelKo: '얻은 은화', unitKo: '은화', max: 100000000 },
  { key: 'bossClearTimeSec', labelKo: '보스전 시간', unitKo: '초', max: 86400 },
]);
const STAT_KEYS = STAT_DEFS.map((d) => d.key);
const STAT_BY_KEY = new Map(STAT_DEFS.map((d) => [d.key, d]));

export const GRADE_THRESHOLDS = freezeDeep([
  { grade: 'S', minScore: 900 }, { grade: 'A', minScore: 700 },
  { grade: 'B', minScore: 450 }, { grade: 'C', minScore: 0 },
]);

const ID_RE = /^[a-z][a-z0-9_]{2,63}$/;
const RESERVED_IDS = new Set(['constructor', 'prototype', '__proto__']);
const isId = (v) => typeof v === 'string' && ID_RE.test(v) && !RESERVED_IDS.has(v);
const KO_RE = /[가-힣]/;
const hasOwn = (o, k) => Object.prototype.hasOwnProperty.call(o, k);

// descriptor 전용 스냅샷: getter를 실행하지 않고 accessor/비열거/미등록 키를 거부.
function snapshotObject(input, allowedKeys) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return null;
  const proto = Object.getPrototypeOf(input);
  if (proto !== Object.prototype && proto !== null) return null;
  const allowed = new Set(allowedKeys);
  const out = {};
  for (const key of Reflect.ownKeys(input)) {
    if (typeof key !== 'string' || !allowed.has(key)) return null;
    const desc = Object.getOwnPropertyDescriptor(input, key);
    if (!desc || !('value' in desc) || !desc.enumerable) return null;
    out[key] = desc.value;
  }
  return out;
}
function snapshotArray(input, maxLen) {
  if (!Array.isArray(input)) return null;
  const lenDesc = Object.getOwnPropertyDescriptor(input, 'length');
  if (!lenDesc || !('value' in lenDesc)) return null;
  const len = lenDesc.value;
  if (!Number.isInteger(len) || len < 0 || len > maxLen) return null;
  const out = [];
  for (let i = 0; i < len; i++) {
    const desc = Object.getOwnPropertyDescriptor(input, String(i));
    if (!desc || !('value' in desc) || !desc.enumerable) return null; // sparse/accessor 거부
    out.push(desc.value);
  }
  for (const key of Reflect.ownKeys(input)) {
    if (key === 'length') continue;
    if (typeof key !== 'string' || !/^(0|[1-9]\d*)$/.test(key) || Number(key) >= len) return null;
  }
  return out;
}
const isIntIn = (v, min, max) => Number.isInteger(v) && v >= min && v <= max;
const fail = (reason) => freezeDeep({ ok: false, reason });

export function validateCatalog(credits = CREDITS, bridge = BRIDGE_LINES) {
  const errors = [];
  const c = snapshotArray(credits, 64); const b = snapshotArray(bridge, 64);
  if (!c || c.length === 0) errors.push('credits_invalid');
  if (!b || b.length === 0) errors.push('bridge_invalid');
  const seen = new Set();
  if (c) for (const raw of c) {
    const e = snapshotObject(raw, ['id', 'roleKo', 'namesKo']);
    if (!e || !isId(e.id) || seen.has(e.id)) { errors.push('credit_id'); continue; }
    seen.add(e.id);
    const names = snapshotArray(e.namesKo, 16);
    if (typeof e.roleKo !== 'string' || !KO_RE.test(e.roleKo) || e.roleKo.length > 30
      || !names || names.length === 0
      || names.some((n) => typeof n !== 'string' || !KO_RE.test(n) || n.length > 40)) errors.push('credit_text');
  }
  if (b) for (const raw of b) {
    const e = snapshotObject(raw, ['id', 'speakerKo', 'textKo']);
    if (!e || !isId(e.id) || seen.has(e.id)) { errors.push('bridge_id'); continue; }
    seen.add(e.id);
    if (typeof e.speakerKo !== 'string' || !KO_RE.test(e.speakerKo) || e.speakerKo.length > 20
      || typeof e.textKo !== 'string' || !KO_RE.test(e.textKo) || e.textKo.length > 120) errors.push('bridge_text');
  }
  return freezeDeep({ ok: errors.length === 0, errors });
}

function readStats(rawStats) {
  const s = snapshotObject(rawStats, STAT_KEYS);
  if (!s) return null;
  for (const key of STAT_KEYS) {
    if (!hasOwn(s, key) || !isIntIn(s[key], key === 'level' ? 1 : 0, STAT_BY_KEY.get(key).max)) return null;
  }
  if (s.eliteKills > s.kills) return null;
  if (s.bossClearTimeSec > s.playTimeSec && s.playTimeSec > 0) return null;
  return s;
}

export function scoreStats(rawStats) {
  const s = readStats(rawStats);
  if (!s) return fail('stats_invalid');
  // 결정론 점수(0~1000 가설): 수집/의뢰/레벨/정예 가점, 사망 감점, 빠른 보스전 가점.
  let score = 0;
  score += Math.round((s.collectiblesFound / 15) * 300);
  score += Math.min(200, s.questsCompleted * 10);
  score += Math.min(150, s.level * 5);
  score += Math.min(150, s.eliteKills * 5);
  score += s.bossClearTimeSec > 0 && s.bossClearTimeSec <= 300 ? 100 : s.bossClearTimeSec <= 600 ? 50 : 0;
  score += Math.min(100, Math.floor(s.kills / 10));
  score -= Math.min(200, s.deaths * 10);
  score = Math.max(0, Math.min(1000, score));
  const grade = GRADE_THRESHOLDS.find((g) => score >= g.minScore).grade;
  return freezeDeep({ ok: true, score, grade });
}

// 엔딩 요약 계획: 완료 기록이 정확히 있어야만 크레딧/브릿지/2막 해금을 연다(위조 거부).
export function planFinaleSummary(input) {
  const snap = snapshotObject(input, ['completionRecords', 'stats', 'heroNameKo']);
  if (!snap) return fail('input_invalid');
  const records = snapshotArray(snap.completionRecords, 256);
  if (!records || records.some((r) => typeof r !== 'string' || r.length > 80)) return fail('records_invalid');
  if (new Set(records).size !== records.length) return fail('records_duplicate');
  if (!records.includes(ACT1_COMPLETION_RECORD)) return fail('act1_not_cleared');
  if (typeof snap.heroNameKo !== 'string' || !KO_RE.test(snap.heroNameKo) || snap.heroNameKo.length > 20) return fail('hero_name_invalid');
  const scored = scoreStats(snap.stats);
  if (!scored.ok) return scored;
  const s = readStats(snap.stats);
  const rows = STAT_DEFS.map((d) => ({ key: d.key, labelKo: d.labelKo, unitKo: d.unitKo, value: s[d.key] }));
  return freezeDeep({
    ok: true,
    heroNameKo: snap.heroNameKo,
    score: scored.score, grade: scored.grade,
    completionPct: Math.round((s.collectiblesFound / 15) * 100),
    statRows: rows,
    credits: CREDITS, bridgeLines: BRIDGE_LINES,
    unlock: { actId: ACT2_ID, record: ACT1_COMPLETION_RECORD },
    verification: VERIFICATION_LEVELS.MODULE,
  });
}

// 2막 해금 영수증: 같은 receiptId 재전송/재접속 시 중복 해금 처리 0(원자 저장 규격).
export function planAct2Unlock(input) {
  const snap = snapshotObject(input, ['completionRecords', 'receiptId', 'claimedReceiptIds']);
  if (!snap) return fail('input_invalid');
  if (!isId(snap.receiptId)) return fail('receipt_invalid');
  const records = snapshotArray(snap.completionRecords, 256);
  const claimed = snapshotArray(snap.claimedReceiptIds, 1024);
  if (!records || records.some((r) => typeof r !== 'string')) return fail('records_invalid');
  if (!claimed || claimed.some((r) => !isId(r))) return fail('claimed_invalid');
  if (new Set(claimed).size !== claimed.length) return fail('claimed_duplicate');
  if (!records.includes(ACT1_COMPLETION_RECORD)) return fail('act1_not_cleared');
  if (claimed.includes(snap.receiptId)) {
    return freezeDeep({ ok: true, alreadyClaimed: true, unlockActId: null, saveAtomically: [] });
  }
  return freezeDeep({
    ok: true, alreadyClaimed: false, unlockActId: ACT2_ID,
    saveAtomically: ['act2_unlock', 'receipt:' + snap.receiptId],
  });
}
