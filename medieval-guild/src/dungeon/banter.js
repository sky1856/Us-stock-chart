// banter.js — Gemini BYOK 동료 대사(선택 기능).
// 보안 기준(Dot 검수): 키는 저장소 코드·브라우저 영구 저장소(localStorage)·로그에 남기지 않는다.
// 사용자가 직접 입력한 키는 sessionStorage(탭 세션)에만 임시 보관되고 창을 닫으면 자동 소멸한다.
// 키 미입력·오프라인·할당량 초과 시 즉시 로컬 전술 대사로 폴백해 플레이가 막히지 않는다.
// 실시간 전투의 0ms 판단은 전부 dungeon3d.js(로컬 AI)가 담당하며, 이 모듈은 비동기 대사 생성만 맡는다.
import { WORLD_CONTEXT } from './story.js';

export const GEMINI_KEY_STORAGE = 'ashen:geminiKey'; // sessionStorage 키 이름(영구 저장 아님)
export const GEMINI_MODEL = 'gemini-2.5-flash';
export const GEMINI_ENDPOINT = 'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent';
export const BANTER_TIMEOUT_MS = 3500;

const KEY_RE = /^[A-Za-z0-9_\-]{20,120}$/;

export function sanitizeKey(raw) {
  return String(raw == null ? '' : raw).trim();
}
export function isValidKey(raw) {
  const k = sanitizeKey(raw);
  return KEY_RE.test(k);
}
export function maskKey(raw) {
  const k = sanitizeKey(raw);
  if (!k) return '';
  if (k.length <= 8) return '•'.repeat(k.length);
  return k.slice(0, 4) + '•'.repeat(Math.min(12, k.length - 8)) + k.slice(-4);
}

let memKey = ''; // sessionStorage를 못 쓰는 환경(프라이버시 모드)의 메모리 임시 보관 — 탭 종료 시 소멸
function storeOf(storage) {
  if (storage) return storage;
  try { return window.sessionStorage; } catch { return null; }
}
export function getKey(storage) {
  if (storage === undefined) {
    const st = storeOf(null);
    if (!st) return sanitizeKey(memKey);
    try { return sanitizeKey(st.getItem(GEMINI_KEY_STORAGE) || ''); } catch { return ''; }
  }
  try { return sanitizeKey(storage ? storage.getItem(GEMINI_KEY_STORAGE) || '' : ''); } catch { return ''; }
}
export function setKey(raw, storage) {
  const k = sanitizeKey(raw);
  if (!isValidKey(k)) return { ok: false, reason: 'invalid' };
  if (storage === undefined) {
    const st = storeOf(null);
    if (!st) { memKey = k; return { ok: true, masked: maskKey(k), persist: 'memory' }; }
    try { st.setItem(GEMINI_KEY_STORAGE, k); return { ok: true, masked: maskKey(k), persist: 'session' }; } catch { memKey = k; return { ok: true, masked: maskKey(k), persist: 'memory' }; }
  }
  if (!storage) return { ok: false, reason: 'no_storage' };
  try { storage.setItem(GEMINI_KEY_STORAGE, k); return { ok: true, masked: maskKey(k), persist: 'session' }; } catch { return { ok: false, reason: 'no_storage' }; }
}
export function clearKey(storage) {
  memKey = '';
  if (storage === undefined) {
    const st = storeOf(null);
    try { if (st) st.removeItem(GEMINI_KEY_STORAGE); } catch { /* 무시 */ }
    return true;
  }
  try { if (storage) storage.removeItem(GEMINI_KEY_STORAGE); } catch { /* 무시 */ }
  return true;
}
export function hasKey(storage) { return isValidKey(getKey(storage)); }

/* ── 이벤트별 프롬프트 ───────────────────────────────────── */
const EVENT_HINT = {
  boss_enter: '보스 아즈고라스와 조우했다. 동료 한 명이 짧게 긴장·각오를 말한다.',
  hazard_eruption: '보스가 붉은 예고 장판(지옥불 분출)을 깔았다. 동료가 회피를 외친다.',
  hazard_charge: '보스가 돌진 경로를 예고했다. 동료가 옆으로 피하라고 외친다.',
  hazard_sweep: '보스가 도끼를 크게 휘두를 준비다. 동료가 거리를 벌리라고 외친다.',
  enrage: '보스가 50% 이하로 떨어져 광폭화했다. 동료가 위기에 처한 파티를 독려한다.',
  legendary_drop: '전설 아이템을 주웠다. 동료가 전설 드롭에 짧게 감탄한다.',
  companion_join: '스토리 동료가 합류했다. 새 동료가 첫마디를 한다.',
  floor_enter: '새 층에 들어섰다. 동료가 짧은 전술 조언을 한다.',
  dungeon_event: '심연 던전에서 기묘한 사건이 일어났다. 동료가 짧게 반응한다.',
  advice: '리아 또는 코르반이 현재 전투 상황을 보고 전술 조언을 한다.',
};

export function buildPrompt(event, data = {}) {
  const hint = EVENT_HINT[event] || '동료 한 명이 짧게 반응한다.';
  const who = data.who ? data.who + '의 성격과 말투로' : '동료 한 명의 성격과 말투로';
  const extra = data.detail ? ' 상황: ' + data.detail : '';
  const persona = data.persona ? ' 캐릭터 설정: ' + data.persona : '';
  return WORLD_CONTEXT + persona + '\n\n' + hint + extra + '\n' + who + ' 한국어 1~2문장(최대 60자)으로 대사만 출력하라. 따옴표·해설·이모지 없이 대사 본문만.';
}

/* ── 로컬 폴백 대사(결정론) ─────────────────────────────── */
const FALLBACKS = {
  boss_enter: ['코르반: 저게 아즈고라스다… 붉은 장판이 보이면 즉시 피해!', '리아: 놈의 심장이 불타고 있어요. 약점은 가슴의 핵이에요!', '카엘라: 드디어 마주했군. 불꽃 뒤에 숨지 마라!'],
  hazard_eruption: ['코르반: 지옥불이 쏟아진다 — 붉은 원 밖으로!', '리아: 바닥 장판에서 벗어나요!', '세라: 불기둥이 올라와요, 조심하세요!'],
  hazard_charge: ['코르반: 돌진 경로다! 옆으로 빠져!', '리아: 빨간 길에서 벗어나세요!', '발렌: 창이 온다 — 측면으로!'],
  hazard_sweep: ['코르반: 도끼다! 뒤로 물러서!', '리아: 사거리 밖으로!', '발렌: 큰 일격이 온다. 거리를 벌려라!'],
  enrage: ['코르반: 광폭화했다! 버텨야 해!', '리아: 놈이 미쳤어요 — 치유부터!', '세라: 아셀 님, 제 뒤로 오세요!'],
  legendary_drop: ['리아: 전설이에요…! 이건 대박이에요!', '카엘라: 제법인데? 이 정도면 심연도 싸울 만하지.', '코르반: 전설의 유물이라니. 길드가 다시 설 날이 머지않았군.'],
  companion_join: ['카엘라: 내 불꽃을 쓰고 싶으면 내 뒤에 서라.', '세라: 모두 무사히 돌아갑시다. 제가 지킬게요.', '발렌: 이 창은 아즈고라스를 위해 남겨두었다.'],
  floor_enter: ['코르반: 적이 많다. 좁은 길로 몰아넣자.', '리아: 제 뒤를 쫓아오는 놈부터 노려요!', '카엘라: 뭉쳐 있으면 내 불꽃으로 쓸어주지.'],
  dungeon_event: ['리아: 잠깐… 방금 그림자가 움직였어요.', '코르반: 검은 소금 냄새다. 오염이 더 퍼졌어.'],
  advice: ['코르반: 내가 어그로를 끌 테니 뒤에서 때려!', '리아: 약점 간파 — 지금 놈에게 집중해요!'],
};

function hashStr(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}
export function localBanter(event, data = {}) {
  if (data.persona === 'companion' || (data.who && data.fallbackLine)) return data.fallbackLine;
  const pool = FALLBACKS[event] || FALLBACKS.advice;
  const idx = hashStr(String(event) + '|' + String(data.who || '') + '|' + String(data.seed || '')) % pool.length;
  return pool[idx];
}

/* ── Gemini 응답 파싱(모의 응답 QA 포함) ─────────────────── */
export function parseGeminiResponse(json) {
  if (!json || typeof json !== 'object') return '';
  if (json.error) return '';
  const parts = json.candidates && json.candidates[0] && json.candidates[0].content && json.candidates[0].content.parts;
  if (!Array.isArray(parts)) return '';
  const text = parts.map((p) => (p && typeof p.text === 'string' ? p.text : '')).join(' ').trim();
  return text.replace(/\s+/g, ' ').replace(/^["“”']|["“”']$/g, '').slice(0, 140);
}

export function buildRequest(rawKey, prompt) {
  return {
    url: GEMINI_ENDPOINT,
    init: {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': rawKey },
      body: JSON.stringify({
        contents: [{ role: 'user', parts: [{ text: prompt }] }],
        generationConfig: { temperature: 0.9, maxOutputTokens: 80, topP: 0.9 },
        safetySettings: [],
      }),
    },
  };
}

/** 비동기 대사 요청 — 키 없으면 즉시 로컬 폴백. 절대 예외를 던지지 않는다. */
export async function requestBanter(event, data = {}, opts = {}) {
  const fallback = localBanter(event, data);
  const key = getKey(opts.storage);
  if (!isValidKey(key)) return { text: fallback, source: 'local' };
  const fetchImpl = opts.fetchImpl || (typeof fetch === 'function' ? fetch : null);
  if (!fetchImpl) return { text: fallback, source: 'local' };
  const timeoutMs = Math.max(30, Math.min(8000, opts.timeoutMs || BANTER_TIMEOUT_MS));
  const req = buildRequest(key, buildPrompt(event, data));
  const ctrl = typeof AbortController === 'function' ? new AbortController() : null;
  let timer = null;
  // 사용자 정의 fetch가 AbortSignal을 무시하는 경우에도 반드시 timeoutMs 안에 폴백으로 복귀한다.
  const timeoutP = new Promise((_, reject) => {
    timer = setTimeout(() => { try { ctrl && ctrl.abort(); } catch { /* */ } reject(new Error('banter timeout')); }, timeoutMs);
  });
  try {
    const res = await Promise.race([Promise.resolve().then(() => fetchImpl(req.url, { ...req.init, signal: ctrl ? ctrl.signal : undefined })), timeoutP]);
    if (!res || !res.ok) return { text: fallback, source: 'local' };
    const json = await Promise.race([res.json(), timeoutP]);
    const text = parseGeminiResponse(json);
    if (!text) return { text: fallback, source: 'local' };
    return { text, source: 'gemini' };
  } catch (e) {
    return { text: fallback, source: 'local' };
  } finally {
    if (timer) clearTimeout(timer);
  }
}
