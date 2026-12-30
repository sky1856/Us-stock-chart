/* ============================================================================
 * 《꺼져가는 등불의 순례》 2막 — arden_handoff_state.js  (DOT 04:30 P0)
 *  · 1막 → 2막 외성 → 실내(대성당·알현실) → 외성 귀환의 「실제 인계 상태」 단일 기준표
 *  · Lv.26 · 순례자 고정값 제거: 1막 저장본(darksalt_act1.auto.save_envelope_v1)에서
 *      실제 캐릭터 이름·레벨·직업을 읽고, 없을 때만 기본값(순례자 · Lv.26)으로 폴백한다.
 *  · 인계(handoff) 상태: 외성에서 실내로 들어갈 때 위치·구역·프리뷰 여부·귀환 앵커·캐릭터를
 *      localStorage 에 기록하고 readback 으로 성공을 확인한다(실패 시 이동 차단).
 *  · 2막 스토리 영수증(story): 「공주의 명령서」·「서임 증표(receipt)」 — 알현실(내성) 입장 권한.
 *      · 키: darksalt_act2_story_v1  { v:1, princessOrder:boolean, sealReceipt:boolean, updatedAt }
 *      · 2막 3단계(stage03)에서 명령서·서임 증표를 얻는 시점에 이 키에 기록하면 잠금이 열린다.
 *      · 알현실 입장은 princessOrder && sealReceipt 둘 다 true 일 때만 허용.
 *      · 대성당 일반 방문은 스토리와 무관하게 항상 허용(외성 탐방과 구분 유지).
 *  · 의존성 0 · ESM · 브라우저 전용(로그인 없음).
 * ========================================================================== */
export const MODULE_ID = 'arden_handoff_state';
export const MODULE_VERSION = '1.0.0';

export const ACT1_SAVE_KEY = 'darksalt_act1.auto.save_envelope_v1';
export const HANDOFF_KEY = 'darksalt_act2_handoff_v1';
export const STORY_KEY = 'darksalt_act2_story_v1';
export const HANDOFF_TTL_MS = 2 * 60 * 60 * 1000;   /* 2시간 — 같은 탭/탭 복귀 인계 */

const DEFAULT_IDENTITY = Object.freeze({ heroName: '순례자', level: 26, classId: null, classNameKo: '아덴 순례 기사' });
const CLASS_NAMES = { warrior: '전사', mage: '마법사', rogue: '도적', archer: '궁수' };

function storage() {
  try { if (typeof localStorage !== 'undefined' && localStorage) return localStorage; } catch (e) { /* noop */ }
  return null;
}
function readJSON(key) {
  const st = storage(); if (!st) return null;
  try { const raw = st.getItem(key); if (!raw) return null; const j = JSON.parse(raw); return (j && typeof j === 'object') ? j : null; }
  catch (e) { return null; }
}
function writeJSONVerify(key, value) {
  const st = storage();
  if (!st) return { ok: false, reason: 'no_storage', key };
  let raw;
  try { raw = JSON.stringify(value); } catch (e) { return { ok: false, reason: 'not_serializable', key }; }
  try { st.setItem(key, raw); } catch (e) { return { ok: false, reason: 'write_failed', key }; }
  try {
    const back = st.getItem(key);
    if (back !== raw) return { ok: false, reason: 'readback_mismatch', key, bytes: raw.length, readBytes: back ? back.length : 0 };
  } catch (e) { return { ok: false, reason: 'readback_failed', key }; }
  return { ok: true, key, bytes: raw.length };
}

/* ── 1막 저장본 → 실제 캐릭터(이름·레벨·직업) ── */
export function readAct1Identity() {
  const env = readJSON(ACT1_SAVE_KEY);
  const p = env && (env.payload || env.data || env);
  if (!p || typeof p !== 'object') return Object.assign({}, DEFAULT_IDENTITY, { source: 'default' });
  const heroName = (typeof p.heroName === 'string' && p.heroName.trim()) ? p.heroName.trim() : DEFAULT_IDENTITY.heroName;
  const levelNum = Number(p.level);
  const level = (Number.isFinite(levelNum) && levelNum >= 1 && levelNum <= 200) ? Math.floor(levelNum) : DEFAULT_IDENTITY.level;
  const classId = (typeof p.classId === 'string' && p.classId) ? p.classId : null;
  const classNameKo = (classId && CLASS_NAMES[classId]) ? CLASS_NAMES[classId] : DEFAULT_IDENTITY.classNameKo;
  /* 동반(동료·강아지)·유품·퀘스트 존재 여부는 인계 확인용 요약으로만 노출 */
  const companions = Array.isArray(p.companions) ? p.companions.length : (p.companionCount != null ? Number(p.companionCount) || 0 : 0);
  return {
    heroName, level, classId, classNameKo, source: 'act1_save',
    hasHeirloom: !!(p.heirloom && p.heirloom.stage), letter: !!p.letter,
    questDone: Array.isArray(p.quest) ? p.quest.filter(function (q) { return q && q.done; }).length : 0,
    companions,
    dog: !!(p.dogKitchen || p.dog),
    waypoints: p.waypoints ? { village: !!p.waypoints.village, watchtower: !!p.waypoints.watchtower, ardenOuter: !!p.waypoints.ardenOuter } : null
  };
}

/* ── 2막 스토리 영수증 — 알현실(내성) 입장 권한 ── */
function normalizeStory(raw) {
  const s = (raw && typeof raw === 'object') ? raw : {};
  const nested = (s.stage03 && typeof s.stage03 === 'object') ? s.stage03 : {};
  const pick = function (k) {
    const a = s[k], b = nested[k];
    if (typeof a === 'boolean') return a;
    if (typeof b === 'boolean') return b;
    if (a && typeof a === 'object' && a.granted === true) return true;
    if (b && typeof b === 'object' && b.granted === true) return true;
    return false;
  };
  return { v: 1, princessOrder: pick('princessOrder'), sealReceipt: pick('sealReceipt'), updatedAt: Number(s.updatedAt) || 0 };
}
export function readStory() { return normalizeStory(readJSON(STORY_KEY)); }
export function hasThroneAccess() {
  const s = readStory();
  return !!(s.princessOrder && s.sealReceipt);
}
/** 명령서·서임 영수증 부여(2막 stage03 전용 · QA) — readback 실패 시 ok:false */
export function grantStory(key, granted) {
  if (key !== 'princessOrder' && key !== 'sealReceipt') return { ok: false, reason: 'unknown_key' };
  const cur = readStory();
  cur[key] = granted !== false;
  cur.updatedAt = Date.now();
  const w = writeJSONVerify(STORY_KEY, cur);
  return Object.assign({ state: cur }, w);
}
export function resetStory() {
  const st = storage(); if (st) { try { st.removeItem(STORY_KEY); } catch (e) { /* noop */ } }
  return readStory();
}

/* ── 인계(handoff) 상태 — 외성 ↔ 실내(대성당·알현실) ── */
export function readHandoff() {
  const h = readJSON(HANDOFF_KEY);
  if (!h || h.v !== 1) return null;
  const at = Number(h.savedAt) || 0;
  if (at && (Date.now() - at) > HANDOFF_TTL_MS) return null;
  return h;
}
export function clearHandoff() {
  const st = storage(); if (st) { try { st.removeItem(HANDOFF_KEY); } catch (e) { /* noop */ } }
  return true;
}
/** 인계 상태 기록 — readback 확인(실패 시 {ok:false} → 포탈 이동 차단) */
export function writeHandoff(patch) {
  const prev = readHandoff() || {};
  const next = Object.assign({ v: 1 }, prev, (patch && typeof patch === 'object') ? patch : {}, { savedAt: Date.now() });
  if (next.identity && typeof next.identity === 'object') {
    next.identity = { heroName: next.identity.heroName || DEFAULT_IDENTITY.heroName, level: next.identity.level || DEFAULT_IDENTITY.level, classId: next.identity.classId || null, classNameKo: next.identity.classNameKo || DEFAULT_IDENTITY.classNameKo };
  }
  const w = writeJSONVerify(HANDOFF_KEY, next);
  return Object.assign({ state: next }, w);
}

/** 실내(대성당·알현실) → 외성 귀환 URL — raw URL 대신 실제 인계(귀환 앵커·프리뷰) 보존 */
export function buildReturnHref(fromAnchor, opts) {
  const o = opts || {};
  const h = readHandoff();
  const anchor = fromAnchor || (h && h.from) || null;
  const q = [];
  if (anchor) q.push('return=' + encodeURIComponent(anchor));
  const pv = typeof o.preview === 'boolean' ? o.preview : !!(h && h.preview);
  if (pv) q.push('preview=1');
  return './act2_arden.html' + (q.length ? '?' + q.join('&') : '');
}

/** 알현실(내성) 입장 권한 — 2막 stage03 공주 명령서·서임 영수증 전에는 잠금. 대성당은 항상 허용 */
export function portalPermission(poiId, opts) {
  const o = opts || {};
  if (poiId === 'keepDoor') {
    if (o.preview === true) {
      return { ok: false, code: 'preview_locked', message: '「내성 알현실은 2막 본편에서 공주의 명령서와 서임 증표를 갖춘 뒤에만 열린다.」\n외성 구경(미리보기) 중에는 알현실로 들어갈 수 없다.' };
    }
    if (!hasThroneAccess()) {
      return { ok: false, code: 'story_locked', message: '「공주의 명령서와 서임 증표 없이는 내성 알현실에 들 수 없다.」\n왕성 알현실의 문은 굳게 닫혀 있다. — 2막 3단계에서 《공주의 명령서》와 서임 증표를 갖추면 열린다.' };
    }
  }
  return { ok: true, code: 'ok', message: '' };
}

export default {
  MODULE_ID, MODULE_VERSION, ACT1_SAVE_KEY, HANDOFF_KEY, STORY_KEY,
  readAct1Identity, readStory, hasThroneAccess, grantStory, resetStory,
  readHandoff, writeHandoff, clearHandoff, buildReturnHref, portalPermission
};
