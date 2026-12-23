// banter.js — Gemini BYOK 동료 대사(선택 기능).
// 보안 기준(Dot #105 후속 리뷰): 브라우저 웹 스토리지·쿠키·IndexedDB 사용 0건(코드·주석 모두).
// 사용자가 설정(☰)에서 명시적으로 저장을 누른 Gemini API 키는 '현재 탭의 JS 메모리 변수'(이 모듈의 memKey)에만
// 머물고, 새로고침하거나 탭을 닫으면 즉시 사라진다. 서버·로그·저장소 어디에도 남기지 않는다.
// 키가 없으면 외부(Google Gemini) 네트워크 호출은 0회이며, 항상 로컬 전술 대사로 즉시 폴백한다.
// 실시간 전투의 0ms 판단은 전부 dungeon3d.js(로컬 AI)가 담당하며, 이 모듈은 비동기 대사 생성만 맡는다.
import { WORLD_CONTEXT } from './story.js';

export const GEMINI_MODEL = 'gemini-2.5-flash';
export const GEMINI_TIER = 'free'; // 제미나이 무료 티어 모델(유료 결제 없이 무료 할당량으로 사용 — 초과 시 로컬 대사 폴백)
export const GEMINI_ENDPOINT = 'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent';
export const BANTER_TIMEOUT_MS = 3500;
export const GEMINI_NOTICE = '외부(Google Gemini 무료 티어 모델 gemini-2.5-flash)로 프롬프트가 전송되며 API 요금이 발생할 수 있고, 새로고침 시 키가 초기화됩니다.';

// 구버전(#105 이전) 탭 세션에 남은 키를 1회 정리한다 — 읽지 않고 삭제만 한다(닷 #112 리뷰).
try { sessionStorage.removeItem('ashen:geminiKey'); } catch { /* 저장소 접근 불가 환경 */ }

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

// 현재 탭의 JS 메모리 전용 — 파일·저장소·서버 어디에도 기록하지 않는다. 새로고침 시 초기화.
let memKey = '';
let memEnabled = false; // 사용자가 설정에서 명시적으로 '켬' 상태인지

export function getKey() {
  return memEnabled ? sanitizeKey(memKey) : '';
}
export function setKey(raw) {
  const k = sanitizeKey(raw);
  if (!isValidKey(k)) return { ok: false, reason: 'invalid' };
  memKey = k;
  memEnabled = true;
  return { ok: true, masked: maskKey(k), persist: 'memory' };
}
export function clearKey() {
  memKey = '';
  memEnabled = false;
  return true;
}
export function hasKey() { return memEnabled && isValidKey(memKey); }
export function isEnabled() { return hasKey(); }
/** 새로고침 시 페이지가 내려가면 메모리 변수까지 초기화된다(테스트용 초기화 훅). */
export function resetMemoryKey() { memKey = ''; memEnabled = false; }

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
  // Batch 3 — 살아있는 AI 모험가(거점 마을·던전 동행) 및 길드 소식
  ai_user_town: '거점 마을을 돌아다니는 AI 모험가 한 명이 지나가며 짧게 인사한다.',
  ai_user_greet: '던전에서 만난 AI 모험가가 파티에게 먼저 말을 건다.',
  ai_user_combat: 'AI 모험가가 함께 싸우며 짧게 외친다.',
  ai_user_leave: 'AI 모험가가 던전을 떠나며 작별 인사를 한다.',
  companion_chat: '동료가 길드나 전투에 대해 짧게 한마디 던진다.',
  tactic_stance: '파티 전술 스탠스를 바꿨다. 동료가 반응한다.',
  loot_dismantle: '전리품을 자동 분해했다. 동료가 한마디 한다.',
  rune_craft: '룬을 합성하거나 룬워드를 발동했다. 동료가 감탄한다.',
  faction: '세력 평판이나 길드 계급이 변했다. 동료가 반응한다.',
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
  // Batch 3 — AI 모험가·길드 소식 로컬 폴백 풀(키 없을 때도 풍부하게)
  ai_user_town: [
    '모험가: 오늘 광장 룬빛이 유난히 밝네요. 대장간 불도 꺼지질 않아요.',
    '모험가: 새 원정로가 열렸다던데요? 전 길드 보급소 원정 지도에서 확인해 보려고요.',
    '모험가: 선술집에 새 의뢰가 붙었다던데, 심연 2층이라더군요.',
    '모험가: 횃불 꼬리가 길게 늘어졌어요. 비 올라나 봐요.',
    '모험가: 연금술사 할머니가 오늘도 물약 솥을 끓이고 있더라고요.',
    '모험가: 성벽 감시탑에서 이상한 빛을 봤어요. 규열이 조금씩 커지는 건가요?',
    '모험가: 모닥불 옆이 제일 따뜻해요. 같이 앉아요.',
    '모험가: 세력 소문 포상금이 올랐다더니… 잿빛 결사대가 사람을 모으고 있다고요.',
  ],
  ai_user_greet: [
    '모험가: 같은 길을 가는군요! 저도 이 층에서 몇 놈 처치하고 왔습니다.',
    '모험가: 조심하세요. 예고 장판은 반드시 한 발 물러서야 해요.',
    '모험가: 당신의 그 활… 꽤 날카롭던데요? 같이 가시죠!',
    '모험가: 이 아래는 서로 등을 막아줘야 해요. 함께 가면 두 배로 버팁니다.',
    '모험가: 코르반 님의 방패 소리가 들리네요. 뒤에 붙어서 갈게요!',
    '모험가: 보스 제단 쪽은 아직 멀었어요. 보급 물약은 챙기셨나요?',
  ],
  ai_user_combat: [
    '모험가: 오른쪽! 활이 구석에서 쏘고 있어요!',
    '모험가: 내가 앞을 막을게요 — 지금이에요!',
    '모험가: 축복의 빛이 좋아요. 한 번 더 부탁합니다!',
    '모험가: 남은 놈은 챔피언뿐! 두꺼운 갑옷을 조심하세요!',
    '모험가: 좋은 일격이었어요! 그 속도면 보스도 겁날걸요.',
    '모험가: 물러서요, 붉은 선이 보여요!',
  ],
  ai_user_leave: [
    '모험가: 저는 여기서 빠질게요. 살아 돌아오길 빌어요!',
    '모험가: 다음에 선술집에서 만나요. 물약 한 잔 사리다.',
    '모험가: 이 은화 한 닢… 제 몫으로 챙겨갑니다. 행운을!',
  ],
  companion_chat: [
    '리아: 소문보다 이 던전이 더 위험하지만 — 보상은 확실해요.',
    '코르반: 내 방패는 언제나 앞에 있다. 뒤에서 마음껏 때려라.',
    '카엘라: 이 불꽃은 식지 않아. 내가 길을 밝혀줄게.',
    '세라: 모두 무사히 돌아가는 것 — 그게 오늘의 목표예요.',
    '발렌: 창은 앞으로 나가는 자의 것이다. 후퇴하지 않는다.',
  ],
  tactic_stance: [
    '코르반: 선봉으로 밀어붙이자! 내가 길을 연다!',
    '리아: 후위 호위가 좋아요 — 제 뒤를 살짝 지켜줘요.',
    '코르반: 보스에게 화력을 모으자. 한 놈만 노려!',
    '세라: 생존 우선 — 무리하지 말고 다치면 바로 빠져요.',
  ],
  loot_dismantle: [
    '리아: 낡은 갑옷은 지금 정리하는 편이 좋아요. 강화석이 되겠네요.',
    '코르반: 쓸 만한 것만 남기고 나머지는 대장간으로 보내자.',
  ],
  rune_craft: [
    '카엘라: 잿불 룬 세 개가 하나로 합쳐졌어? 룬워드가 새겨질 것 같아.',
    '리아: 룬워드가 발동했어요! 이 장비, 지금부터 뭔가 달라요.',
    '코르반: 룬은 순서가 전부다. 잘못 박으면 힘이 잠기지.',
  ],
  faction: [
    '리아: 소식 들어요? 세력 평판이 오르고 있어요. 길드 계급도 곧 오를 거예요.',
    '코르반: 잿빛 결사대가 우리를 기억하기 시작했다. 계급이 한 단계 올랐군.',
  ],
};

function hashStr(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}
export function localBanter(event, data = {}) {
  if (data.fallbackLine) return data.fallbackLine;
  if (data.persona === 'companion') return (FALLBACKS[event] || FALLBACKS.companion_chat)[0];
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
  const key = getKey();
  if (!isValidKey(key)) return { text: fallback, source: 'local' };
  const fetchImpl = opts.fetchImpl || (typeof fetch === 'function' ? fetch : null);
  if (!fetchImpl) return { text: fallback, source: 'local' };
  const timeoutMs = Math.max(30, Math.min(8000, opts.timeoutMs || BANTER_TIMEOUT_MS));
  const req = buildRequest(key, buildPrompt(event, data));
  const ctrl = typeof AbortController === 'function' ? new AbortController() : null;
  let timer = null;
  // 키가 없으면 위에서 이미 로컬 폴백 — 이 아래의 외부 fetch는 키가 있을 때만 실행된다.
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
