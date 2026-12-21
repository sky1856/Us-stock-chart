// 1막 보스 통합 계약 (닷 권고): azgorath→blood_lord 단일 매핑 + 격파 1회 반영.
// #298(엔딩/해금) #305(전설 드롭) #307(보스 패턴)이 공유하는 정본 키는 여기서만 정의한다.
// 순수 함수, DOM/Math.random 없음. 숫자는 테스트 가설.
export const VERIFICATION_LEVELS = Object.freeze(['module', 'integration-contract', 'main-game', 'real-device']);
export const ACT1_BOSS_CANONICAL_ID = 'blood_lord';
export const ACT1_BOSS_DISPLAY_NAME = '아즈고라스';
export const ACT1_BOSS_DEFEAT_RECORD = 'boss_defeat:blood_lord';
export const ACT1_BOSS_ALIASES = Object.freeze({ azgorath: 'blood_lord', blood_lord: 'blood_lord' });
// 소비자별 정본 키: 전부 같은 defeat record 하나를 본다.
export const ACT1_BOSS_CONSUMERS = Object.freeze({
  finale_unlock_298: ACT1_BOSS_DEFEAT_RECORD,
  legendary_drop_305: ACT1_BOSS_DEFEAT_RECORD,
  boss_patterns_307: ACT1_BOSS_DEFEAT_RECORD,
});
const REWARD = Object.freeze({ silver: 1500, xp: 3000 });
// 저장·복원 공통 크기 한도: serialize가 만든 문자열은 deserialize가 항상 받아야 한다.
export const ACT1_SAVE_MAX_CHARS = 100000;
function snap(obj, keys) {
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return null;
  const out = {};
  for (const k of keys) {
    const d = Object.getOwnPropertyDescriptor(obj, k);
    if (d && ('get' in d || 'set' in d)) return null; // getter 미실행
    out[k] = d ? d.value : undefined;
  }
  return out;
}
function snapStrArray(v, max = 1000) {
  if (!Array.isArray(v) || v.length > max) return null;
  const out = [];
  for (let i = 0; i < v.length; i++) {
    const d = Object.getOwnPropertyDescriptor(v, String(i));
    if (!d || 'get' in d || typeof d.value !== 'string' || !d.value) return null; // sparse/getter 거부
    out.push(d.value);
  }
  return out;
}
export function resolveAct1BossId(id) {
  if (typeof id !== 'string') return null;
  return Object.prototype.hasOwnProperty.call(ACT1_BOSS_ALIASES, id) ? ACT1_BOSS_ALIASES[id] : null;
}
// 저장 상태: { records:[], claimedReceiptIds:[], silver, xp } — JSON 직렬화 가능해야 한다.
export function validateSaveState(state) {
  const s = snap(state, ['records', 'claimedReceiptIds', 'silver', 'xp']);
  if (!s) return { ok: false, reason: 'invalid-state' };
  const records = snapStrArray(s.records ?? []);
  const claimed = snapStrArray(s.claimedReceiptIds ?? []);
  if (!records || !claimed) return { ok: false, reason: 'invalid-ledger' };
  if (new Set(records).size !== records.length || new Set(claimed).size !== claimed.length)
    return { ok: false, reason: 'duplicate-ledger' };
  for (const n of [s.silver ?? 0, s.xp ?? 0])
    if (!Number.isSafeInteger(n) || n < 0) return { ok: false, reason: 'invalid-balance' };
  return { ok: true, records, claimedReceiptIds: claimed, silver: s.silver ?? 0, xp: s.xp ?? 0 };
}
// 격파 1회 반영: 별칭(azgorath)으로 들어와도 정본 기록 1개만 생기고,
// 재접속(저장→복원) 후 재격파/재전송은 duplicate로 보상 0.
export function planAct1BossDefeat(input) {
  const s = snap(input, ['bossId', 'runId', 'state']);
  if (!s) return { ok: false, reason: 'invalid-input', silver: 0, xp: 0 };
  const canonical = resolveAct1BossId(s.bossId);
  if (!canonical) return { ok: false, reason: 'unknown-boss', silver: 0, xp: 0 };
  if (typeof s.runId !== 'string' || !s.runId) return { ok: false, reason: 'invalid-run', silver: 0, xp: 0 };
  const v = validateSaveState(s.state ?? {});
  if (!v.ok) return { ok: false, reason: v.reason, silver: 0, xp: 0 };
  const receiptId = `act1_boss_defeat:${canonical}`; // runId 무관 고정키: 새 run으로 우회 불가
  // 성공 반환 전 저장 가능 여부 검사: 장부 상한(1000) 초과·잔액 안전정수 초과면
  // ok:true인데 serializeSave가 null이 되는 상태를 만들지 않는다 (닷 7897941194).
  const checked = (result) => serializeSave(result.nextState) !== null ? result
    : { ok: false, reason: 'save-capacity', canonicalId: canonical, silver: 0, xp: 0 };
  const already = v.records.includes(ACT1_BOSS_DEFEAT_RECORD) || v.claimedReceiptIds.includes(receiptId);
  if (already) {
    // 기록만 있고 영수증이 없는 부분 상태도 재지급 없이 정합화만 제안
    return checked({ ok: true, duplicate: true, canonicalId: canonical, record: ACT1_BOSS_DEFEAT_RECORD,
      receiptId, silver: 0, xp: 0,
      nextState: { records: [...new Set([...v.records, ACT1_BOSS_DEFEAT_RECORD])],
        claimedReceiptIds: [...new Set([...v.claimedReceiptIds, receiptId])], silver: v.silver, xp: v.xp },
      atomicSave: ['records', 'claimedReceiptIds', 'silver', 'xp'] });
  }
  return checked({ ok: true, duplicate: false, canonicalId: canonical, record: ACT1_BOSS_DEFEAT_RECORD,
    receiptId, silver: REWARD.silver, xp: REWARD.xp,
    nextState: { records: [...v.records, ACT1_BOSS_DEFEAT_RECORD],
      claimedReceiptIds: [...v.claimedReceiptIds, receiptId],
      silver: v.silver + REWARD.silver, xp: v.xp + REWARD.xp },
    atomicSave: ['records', 'claimedReceiptIds', 'silver', 'xp'] });
}
// 소비자 게이트: #298 해금/#305 전설 드롭/#307 패턴 완료는 같은 기록으로만 열린다.
export function planAct1BossConsumer(input) {
  const s = snap(input, ['consumer', 'state']);
  if (!s || !Object.prototype.hasOwnProperty.call(ACT1_BOSS_CONSUMERS, s.consumer))
    return { ok: false, reason: 'unknown-consumer', unlocked: false };
  const v = validateSaveState(s.state ?? {});
  if (!v.ok) return { ok: false, reason: v.reason, unlocked: false };
  return { ok: true, consumer: s.consumer, requiresRecord: ACT1_BOSS_CONSUMERS[s.consumer],
    unlocked: v.records.includes(ACT1_BOSS_DEFEAT_RECORD) };
}
export function serializeSave(state) {
  const v = validateSaveState(state);
  if (!v.ok) return null;
  const json = JSON.stringify({ records: v.records, claimedReceiptIds: v.claimedReceiptIds, silver: v.silver, xp: v.xp });
  return json.length <= ACT1_SAVE_MAX_CHARS ? json : null;
}
export function deserializeSave(json) {
  if (typeof json !== 'string' || json.length > ACT1_SAVE_MAX_CHARS) return null;
  let parsed; try { parsed = JSON.parse(json); } catch { return null; }
  const v = validateSaveState(parsed);
  return v.ok ? { records: v.records, claimedReceiptIds: v.claimedReceiptIds, silver: v.silver, xp: v.xp } : null;
}
