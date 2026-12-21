// GGG6 — 1막 엔딩 에필로그 v4.8 (순수 로직, DOM/Math.random 없음)
// 아즈고라스(blood_lord) 격파 후 엔딩 컷신 대사·보상 정산·2막 항구 예고 카드.
// 정본 기록 boss_defeat:blood_lord 없이는 엔딩/보상이 열리지 않고, 기록을 생성하지 않는다.
// 보상은 고정 영수증 키로 멱등(중복 수령 0), 타 시스템 영수증은 무시, 위조 자체 영수증은 거부.
// 숫자·보상은 테스트 가설이며 본편 통합·실기기 미검증.
export const VERIFICATION_LEVELS = Object.freeze({ module: 'module-qa', integration: 'unverified', device: 'unverified' });
export const BOSS_ID = 'blood_lord';
export const BOSS_ALIAS = 'azgorath';
export const DEFEAT_RECORD = 'boss_defeat:blood_lord';
// 정본 영수증 키: GGG10 통합 계약(ENDING_RECEIPT_KEY)과 동일해야 한다.
// 구 키(act1_ending:epilogue_reward)는 자체 네임스페이스 위조로 fail-closed 거부된다.
export const RECEIPT_KEY = 'act1_ending:blood_lord';
export const LEDGER_CAP = 1000;

const SCENES = [
  { id: 'altar_fall', title: '심연 제단의 붕괴', speaker: '내레이션', lines: ['금빛 아레나의 불꽃이 잦아들고, 아즈고라스의 그림자가 재로 흩어진다.', '카타콤 깊은 곳에서 오래된 종이 한 번 울렸다.'], cue: 'boss_defeat' },
  { id: 'goddess_voice', title: '여신의 목소리', speaker: '초코 여신', lines: ['잘했다, 작은 용사여. 아르덴의 새벽은 네 손으로 열렸구나.', '허나 피의 항구 너머, 더 짙은 그림자가 배를 기다리고 있다.'], cue: 'goddess' },
  { id: 'town_dawn', title: '잿빛 새벽', speaker: '브람', lines: ['성문이 열렸다! 다들 나와 보게, 해가 뜬다고!', '오늘은 여관에서 내가 한턱 쏘지. 영웅은 공짜야.'], cue: 'town_dawn' },
  { id: 'companions', title: '동료들의 인사', speaker: '리아', lines: ['끝난 줄 알았지? 항구까지는 내가 길 안내할게.', '아셀은 벌써 배편을 알아보고 있더라.'], cue: 'companions' },
  { id: 'harbor_teaser', title: '피의 항구 예고', speaker: '내레이션', lines: ['2막 — 피의 항구. 타락한 대주교의 종이 바다 위에서 울린다.', '새로운 배와 새로운 적이, 잿빛 새벽 너머에서 기다린다.'], cue: 'act2_teaser' },
];
const REWARD = Object.freeze({ silver: 1200, xp: 800, itemId: 'blood_lord_crest', titleId: 'arden_dawn_hero' });
const TEASER = Object.freeze({ act: 2, zoneId: 'blood_harbor', title: '2막 — 피의 항구', bossId: 'fallen_archbishop', unlockRecord: DEFEAT_RECORD, lines: ['항구의 종이 울리고, 타락한 대주교가 부두에 선다.', '배를 타고 잿빛 바다를 건너라.'] });
export const ENDING_SCENES = Object.freeze(SCENES.map(s => Object.freeze({ ...s, lines: Object.freeze([...s.lines]) })));
export const ENDING_REWARD = REWARD;
export const ACT2_TEASER = TEASER;

function snap(v, depth = 0) {
  if (depth > 6) return undefined;
  if (v === null || typeof v !== 'object') return (typeof v === 'number' && !Number.isFinite(v)) ? undefined : v;
  if (Array.isArray(v)) {
    if (Object.keys(v).length !== v.length) return undefined;
    const out = [];
    for (let i = 0; i < v.length; i++) { const d = Object.getOwnPropertyDescriptor(v, i); if (!d || !('value' in d)) return undefined; const s = snap(d.value, depth + 1); if (s === undefined && d.value !== undefined) return undefined; out.push(s); }
    return out;
  }
  const out = {};
  for (const k of Object.getOwnPropertyNames(v)) {
    const d = Object.getOwnPropertyDescriptor(v, k);
    if (!d || !('value' in d)) return undefined;
    if (k === '__proto__' || k === 'constructor' || k === 'prototype') return undefined;
    const s = snap(d.value, depth + 1); if (s === undefined && d.value !== undefined) return undefined;
    out[k] = s;
  }
  return out;
}
const isStr = v => typeof v === 'string' && v.length > 0 && v.length <= 200;
const hasHangul = v => /[가-힣]/.test(v);

export function validateScene(scene) {
  const s = snap(scene); if (!s || typeof s !== 'object' || Array.isArray(s)) return { ok: false, reason: 'scene-shape' };
  if (!isStr(s.id) || !/^[a-z][a-z0-9_]*$/.test(s.id)) return { ok: false, reason: 'scene-id' };
  if (!isStr(s.title) || !hasHangul(s.title) || !isStr(s.speaker) || !hasHangul(s.speaker)) return { ok: false, reason: 'scene-label' };
  if (!Array.isArray(s.lines) || s.lines.length < 1 || s.lines.length > 6 || !s.lines.every(l => isStr(l) && hasHangul(l))) return { ok: false, reason: 'scene-lines' };
  if (!isStr(s.cue) || !/^[a-z][a-z0-9_]*$/.test(s.cue)) return { ok: false, reason: 'scene-cue' };
  return { ok: true };
}
export function validateCatalog(scenes = ENDING_SCENES) {
  const c = snap(scenes); if (!Array.isArray(c) || c.length !== SCENES.length) return { ok: false, reason: 'catalog-size' };
  const ids = new Set();
  for (let i = 0; i < c.length; i++) {
    if (!validateScene(c[i]).ok) return { ok: false, reason: 'catalog-scene' };
    if (ids.has(c[i].id)) return { ok: false, reason: 'catalog-duplicate' };
    ids.add(c[i].id);
    if (c[i].id !== SCENES[i].id || c[i].cue !== SCENES[i].cue) return { ok: false, reason: 'catalog-order' };
  }
  return { ok: true, count: c.length };
}
export function listScenes() { return ENDING_SCENES.map(s => ({ ...s, lines: [...s.lines] })); }
export function getScene(id) { const s = ENDING_SCENES.find(x => x.id === id); return s ? { ...s, lines: [...s.lines] } : null; }

export function planEnding(input) {
  const s = snap(input); if (!s || typeof s !== 'object' || Array.isArray(s)) return { ok: false, reason: 'input-shape', fired: [] };
  if (!Array.isArray(s.records) || !s.records.every(r => typeof r === 'string')) return { ok: false, reason: 'records-shape', fired: [] };
  const seen = s.seen === undefined ? [] : s.seen;
  if (!Array.isArray(seen) || !seen.every(x => typeof x === 'string')) return { ok: false, reason: 'seen-shape', fired: [] };
  for (let i = 0; i < seen.length; i++) if (seen[i] !== SCENES[i]?.id) return { ok: false, reason: 'seen-not-prefix', fired: [] };
  if (!s.records.includes(DEFEAT_RECORD)) return { ok: false, reason: 'defeat-record-missing', fired: [], grantsRecord: null };
  const next = SCENES[seen.length];
  if (!next) return { ok: true, fired: [], complete: true, grantsRecord: null, teaser: { ...TEASER, lines: [...TEASER.lines] } };
  return { ok: true, fired: [next.id], scene: { ...next, lines: [...next.lines] }, nextSeen: [...seen, next.id], complete: seen.length + 1 === SCENES.length, grantsRecord: null };
}

export function planEndingReward(input) {
  const s = snap(input); const zero = { silver: 0, xp: 0, itemId: null, titleId: null };
  if (!s || typeof s !== 'object' || Array.isArray(s)) return { ok: false, reason: 'input-shape', payout: zero };
  if ('receiptId' in s) return { ok: false, reason: 'receipt-injected', payout: zero };
  if (!Array.isArray(s.records) || !s.records.every(r => typeof r === 'string')) return { ok: false, reason: 'records-shape', payout: zero };
  const ledger = s.ledger === undefined ? [] : s.ledger;
  if (!Array.isArray(ledger) || !ledger.every(r => typeof r === 'string' && r.length <= 200)) return { ok: false, reason: 'ledger-shape', payout: zero };
  if (ledger.length > LEDGER_CAP) return { ok: false, reason: 'save-capacity', payout: zero };
  for (const r of ledger) if (r.startsWith('act1_ending:') && r !== RECEIPT_KEY) return { ok: false, reason: 'receipt-forged', payout: zero };
  if (!s.records.includes(DEFEAT_RECORD)) return { ok: false, reason: 'defeat-record-missing', payout: zero, grantsRecord: null };
  // 은화 잔액은 소수점(센트 단위)이 있을 수 있다 — 정수 강제로 거부하지 않고
  // 센트 정수 연산으로 정확히 보존한다. 센트 미만 잔액·음수·비유한은 거부.
  const silver = s.silver === undefined ? 0 : s.silver, xp = s.xp === undefined ? 0 : s.xp;
  const silverCents = typeof silver === 'number' && Number.isFinite(silver) && silver >= 0
    ? Math.round(silver * 100) : NaN;
  if (!ledger.includes(RECEIPT_KEY) && typeof silver === 'number' && Number.isFinite(silver)
    && silver > (Number.MAX_SAFE_INTEGER - REWARD.silver * 100) / 100
    && Number.isSafeInteger(xp) && xp >= 0) return { ok: false, reason: 'save-capacity', payout: zero };
  if (!Number.isSafeInteger(silverCents) || Math.abs(silver * 100 - silverCents) > 1e-6
    || !Number.isSafeInteger(xp) || xp < 0) return { ok: false, reason: 'wallet-shape', payout: zero };
  const balanceSilver = silverCents / 100;
  if (ledger.includes(RECEIPT_KEY)) return { ok: true, duplicate: true, payout: zero, receiptKey: RECEIPT_KEY,
    nextLedger: [...ledger], nextSilver: balanceSilver, nextXp: xp };
  if (ledger.length >= LEDGER_CAP) return { ok: false, reason: 'save-capacity', payout: zero };
  if (!Number.isSafeInteger(silverCents + REWARD.silver * 100)
    || !Number.isSafeInteger(xp + REWARD.xp)) return { ok: false, reason: 'save-capacity', payout: zero };
  return { ok: true, duplicate: false, payout: { ...REWARD }, receiptKey: RECEIPT_KEY,
    nextLedger: [...ledger, RECEIPT_KEY],
    nextSilver: (silverCents + REWARD.silver * 100) / 100, nextXp: xp + REWARD.xp,
    atomicSave: ['payout', 'receiptKey', 'nextLedger', 'nextSilver', 'nextXp'], grantsRecord: null,
    teaser: { ...TEASER, lines: [...TEASER.lines] } };
}
export function planAct2Teaser(input) {
  const s = snap(input); if (!s || typeof s !== 'object' || Array.isArray(s)) return { ok: false, reason: 'input-shape' };
  if (!Array.isArray(s.records) || !s.records.every(r => typeof r === 'string')) return { ok: false, reason: 'records-shape' };
  if (!s.records.includes(DEFEAT_RECORD)) return { ok: false, reason: 'defeat-record-missing', locked: true };
  return { ok: true, locked: false, teaser: { ...TEASER, lines: [...TEASER.lines] } };
}
