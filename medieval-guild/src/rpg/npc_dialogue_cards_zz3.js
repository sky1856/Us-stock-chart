// ZZ3 — 《템빨》식 우측 소형 NPC 대사 카드 데이터 (1막 아덴 ~ 2막 항구 요새)
// 순수 데이터/판정 모듈: DOM 없음, Math.random 없음, 입력 -> 반환만.
// 숫자는 테스트 가설이며 본편 통합·실화면·실기기 검증 전이다.

export const VERIFICATION_LEVELS = Object.freeze({
  MODULE_QA: 'module-qa-only',
  MAIN_INTEGRATION: 'unverified',
  REAL_DEVICE: 'unverified',
});

// 우측 소형 카드 레이아웃 규격 (실화면 검증 전 가설 수치)
export const CARD_LAYOUT = Object.freeze({
  anchor: 'right',
  maxLines: 2,
  lineMaxChars: 24,
  portraitPx: 56,
  cardMaxWidthPx: 320,
  skipButton: Object.freeze({ label: '건너뛰기', position: 'card_bottom_right' }),
});

export const ACTS = Object.freeze([1, 2]);
export const MOODS = Object.freeze(['neutral', 'smile', 'serious', 'worried', 'stern']);
export const TRIGGERS = Object.freeze([
  'greet', 'idle', 'shop', 'quest_offer', 'quest_progress', 'quest_complete', 'warning', 'farewell',
]);
// SKIP 플래그 규격
//  always      : 언제든 건너뛰기 가능 (인사/잡담/상점/작별)
//  after_first : 첫 열람은 건너뛰기 불가, 재열람부터 가능 (퀘스트/경고)
//  never       : 건너뛰기 불가 (최고 우선순위 경고 전용)
export const SKIP_FLAGS = Object.freeze(['always', 'after_first', 'never']);

const STORY_TRIGGERS = new Set(['quest_offer', 'quest_progress', 'quest_complete', 'warning']);
const CASUAL_TRIGGERS = new Set(['greet', 'idle', 'shop', 'farewell']);

// 트리거별 우선순위/쿨다운 허용 밴드 (위조 수치 차단)
const TRIGGER_BANDS = Object.freeze({
  greet: { priority: [1, 30], cooldownSec: [30, 600] },
  idle: { priority: [1, 20], cooldownSec: [60, 1800] },
  shop: { priority: [10, 40], cooldownSec: [0, 300] },
  quest_offer: { priority: [60, 90], cooldownSec: [0, 0] },
  quest_progress: { priority: [50, 85], cooldownSec: [0, 600] },
  quest_complete: { priority: [70, 95], cooldownSec: [0, 0] },
  warning: { priority: [70, 100], cooldownSec: [60, 3600] },
  farewell: { priority: [1, 30], cooldownSec: [30, 600] },
});

export const NPCS = Object.freeze([
  // 1막 아덴 성채 마을
  { npcId: 'guildmaster_rowen', act: 1, nameKo: '길드장 로웬', role: 'guildmaster' },
  { npcId: 'blacksmith_bram', act: 1, nameKo: '대장장이 브람', role: 'blacksmith' },
  { npcId: 'innkeeper_mira', act: 1, nameKo: '여관주인 미라', role: 'innkeeper' },
  { npcId: 'priestess_luna', act: 1, nameKo: '사제 루나', role: 'priestess' },
  { npcId: 'merchant_tomas', act: 1, nameKo: '상인 토마스', role: 'merchant' },
  { npcId: 'guard_captain_hale', act: 1, nameKo: '경비대장 헤일', role: 'guard_captain' },
  // 2막 항구 요새
  { npcId: 'harbormaster_ive', act: 2, nameKo: '항구장 이브', role: 'harbormaster' },
  { npcId: 'shipwright_kor', act: 2, nameKo: '조선공 코르', role: 'shipwright' },
  { npcId: 'lighthouse_nell', act: 2, nameKo: '등대지기 넬', role: 'lighthouse_keeper' },
  { npcId: 'apothecary_marin', act: 2, nameKo: '약제사 마린', role: 'apothecary' },
  { npcId: 'smuggler_vex', act: 2, nameKo: '밀수꾼 벡스', role: 'smuggler' },
  { npcId: 'inquisitor_rhea', act: 2, nameKo: '심문관 레아', role: 'inquisitor' },
].map((n) => Object.freeze(n)));

const NPC_BY_ID = new Map(NPCS.map((n) => [n.npcId, n]));

// 카드: 초상화 키 npc/<npcId>/<mood>, 짧은 2줄 대사(줄당 24자 이내), SKIP 플래그
function card(id, act, npcId, mood, trigger, lines, skip, priority, cooldownSec) {
  return Object.freeze({
    id, act, npcId, portraitKey: `npc/${npcId}/${mood}`, mood, trigger,
    lines: Object.freeze(lines.slice()), skip, priority, cooldownSec,
  });
}

export const DIALOGUE_CARDS = Object.freeze([
  // ---- 1막 ----
  card('zz3_rowen_greet', 1, 'guildmaster_rowen', 'neutral', 'greet',
    ['돌아왔군, 모험가.', '길드는 늘 열려 있네.'], 'always', 10, 120),
  card('zz3_rowen_quest', 1, 'guildmaster_rowen', 'serious', 'quest_offer',
    ['묘지 아래서 소리가 나네.', '확인하고 와 주게.'], 'after_first', 80, 0),
  card('zz3_rowen_complete', 1, 'guildmaster_rowen', 'smile', 'quest_complete',
    ['잘해냈네, 정말로.', '보상은 창구에서 받게.'], 'after_first', 85, 0),

  card('zz3_bram_greet', 1, 'blacksmith_bram', 'neutral', 'greet',
    ['쇠 냄새가 반갑지?', '뭐든 두드려 주마.'], 'always', 10, 120),
  card('zz3_bram_shop', 1, 'blacksmith_bram', 'smile', 'shop',
    ['날이 무뎌졌구먼.', '강화는 맡겨만 둬.'], 'always', 20, 60),
  card('zz3_bram_warning', 1, 'blacksmith_bram', 'worried', 'warning',
    ['그 검, 금이 갔어.', '던전 가기 전에 고쳐.'], 'after_first', 75, 300),

  card('zz3_mira_greet', 1, 'innkeeper_mira', 'smile', 'greet',
    ['어서 와요, 여행자.', '따뜻한 수프 있어요.'], 'always', 10, 120),
  card('zz3_mira_idle', 1, 'innkeeper_mira', 'neutral', 'idle',
    ['요즘 밤이 길어요.', '소금값도 올랐고요.'], 'always', 5, 600),
  card('zz3_mira_farewell', 1, 'innkeeper_mira', 'smile', 'farewell',
    ['조심히 다녀와요.', '방은 비워 둘게요.'], 'always', 10, 120),

  card('zz3_luna_greet', 1, 'priestess_luna', 'neutral', 'greet',
    ['여신의 빛이 함께하길.', '상처는 없으신가요?'], 'always', 10, 120),
  card('zz3_luna_quest', 1, 'priestess_luna', 'worried', 'quest_offer',
    ['성소가 어두워졌어요.', '촛불을 다시 켜 주세요.'], 'after_first', 78, 0),
  card('zz3_luna_progress', 1, 'priestess_luna', 'serious', 'quest_progress',
    ['아직 어둠이 남아요.', '조금만 더 힘내세요.'], 'after_first', 60, 300),

  card('zz3_tomas_greet', 1, 'merchant_tomas', 'smile', 'greet',
    ['오, 단골이 왔군!', '오늘 물건이 좋아.'], 'always', 10, 120),
  card('zz3_tomas_shop', 1, 'merchant_tomas', 'neutral', 'shop',
    ['소금은 시세대로야.', '깎는 건 사양하네.'], 'always', 20, 60),
  card('zz3_tomas_idle', 1, 'merchant_tomas', 'worried', 'idle',
    ['항구 길이 막혔대.', '물건이 안 들어와.'], 'always', 5, 600),

  card('zz3_hale_greet', 1, 'guard_captain_hale', 'stern', 'greet',
    ['신분을 밝히시오.', '길드 소속이군, 통과.'], 'always', 15, 180),
  card('zz3_hale_warning', 1, 'guard_captain_hale', 'serious', 'warning',
    ['피의 군주가 깨어났소.', '혼자 가지 마시오.'], 'never', 100, 1800),
  card('zz3_hale_quest', 1, 'guard_captain_hale', 'serious', 'quest_offer',
    ['성벽 밖 순찰이 필요하오.', '늑대 무리를 쫓아 주시오.'], 'after_first', 82, 0),

  // ---- 2막 ----
  card('zz3_ive_greet', 2, 'harbormaster_ive', 'neutral', 'greet',
    ['항구에 온 걸 환영해.', '배편은 게시판을 봐.'], 'always', 10, 120),
  card('zz3_ive_quest', 2, 'harbormaster_ive', 'serious', 'quest_offer',
    ['화물선이 사라졌어.', '심해 유적을 살펴봐 줘.'], 'after_first', 84, 0),
  card('zz3_ive_warning', 2, 'harbormaster_ive', 'worried', 'warning',
    ['오늘 밤 폭풍이 와.', '출항은 미루는 게 좋아.'], 'after_first', 80, 900),

  card('zz3_kor_greet', 2, 'shipwright_kor', 'neutral', 'greet',
    ['배 고치러 왔나?', '목재부터 보자고.'], 'always', 10, 120),
  card('zz3_kor_shop', 2, 'shipwright_kor', 'smile', 'shop',
    ['돛은 새것으로 달았어.', '바람만 기다리면 돼.'], 'always', 20, 60),
  card('zz3_kor_progress', 2, 'shipwright_kor', 'serious', 'quest_progress',
    ['용골이 아직 부족해.', '목재를 더 구해 와.'], 'after_first', 62, 300),

  card('zz3_nell_greet', 2, 'lighthouse_nell', 'smile', 'greet',
    ['등대 불은 켜 뒀어요.', '밤바다도 무섭지 않아요.'], 'always', 10, 120),
  card('zz3_nell_idle', 2, 'lighthouse_nell', 'worried', 'idle',
    ['안개 속에 그림자가…', '배는 아니었어요.'], 'always', 8, 900),
  card('zz3_nell_quest', 2, 'lighthouse_nell', 'serious', 'quest_offer',
    ['등대 아래 동굴이 열렸어요.', '안에 뭔가 있어요.'], 'after_first', 80, 0),

  card('zz3_marin_greet', 2, 'apothecary_marin', 'neutral', 'greet',
    ['해독제 찾으세요?', '바다 독은 독하답니다.'], 'always', 10, 120),
  card('zz3_marin_shop', 2, 'apothecary_marin', 'smile', 'shop',
    ['새 비약이 나왔어요.', '한 병 챙겨 가세요.'], 'always', 20, 60),
  card('zz3_marin_complete', 2, 'apothecary_marin', 'smile', 'quest_complete',
    ['재료 고마워요!', '약은 완성됐어요.'], 'after_first', 85, 0),

  card('zz3_vex_greet', 2, 'smuggler_vex', 'smile', 'greet',
    ['쉿, 조용히 해.', '좋은 물건이 있어.'], 'always', 12, 180),
  card('zz3_vex_shop', 2, 'smuggler_vex', 'neutral', 'shop',
    ['출처는 묻지 마.', '값은 현금으로만.'], 'always', 25, 60),
  card('zz3_vex_warning', 2, 'smuggler_vex', 'worried', 'warning',
    ['해적선이 떴어.', '오늘 밤은 숨어 있어.'], 'after_first', 85, 900),

  card('zz3_rhea_greet', 2, 'inquisitor_rhea', 'stern', 'greet',
    ['이단은 용납 못 해요.', '신앙을 증명하세요.'], 'always', 15, 180),
  card('zz3_rhea_quest', 2, 'inquisitor_rhea', 'serious', 'quest_offer',
    ['대주교가 타락했어요.', '요새로 함께 가요.'], 'after_first', 88, 0),
  card('zz3_rhea_warning', 2, 'inquisitor_rhea', 'serious', 'warning',
    ['종소리가 거꾸로 울려요.', '마음이 흔들리면 안 돼요.'], 'after_first', 90, 1200),
]);

const CARD_BY_ID = new Map(DIALOGUE_CARDS.map((c) => [c.id, c]));
const CARD_KEYS = ['id', 'act', 'npcId', 'portraitKey', 'mood', 'trigger', 'lines', 'skip', 'priority', 'cooldownSec'];
const ID_RE = /^zz3_[a-z0-9_]{3,48}$/;
const NPC_ID_RE = /^[a-z][a-z0-9_]{2,40}$/;
// 한글 대사: 한글/공백/기본 문장부호만 허용 (영어·숫자 이름 위조 차단)
const LINE_RE = /^[가-힣][가-힣\s.…·!?,'"“”‘’~\-]*$/;

function fail(reason) { return { ok: false, reason }; }

// descriptor 전용 스냅샷: getter를 절대 실행하지 않고, 접근자/sparse/순환/심볼 키는 거부
function snapshot(value, depth = 0, seen = new Set()) {
  if (value === null || typeof value !== 'object') {
    return (typeof value === 'function' || typeof value === 'symbol' || typeof value === 'bigint')
      ? { ok: false } : { ok: true, value };
  }
  if (depth > 6 || seen.has(value)) return { ok: false };
  seen.add(value);
  const descs = Object.getOwnPropertyDescriptors(value);
  for (const key of Reflect.ownKeys(descs)) {
    if (typeof key === 'symbol') return { ok: false };
    const d = descs[key];
    if ('get' in d || 'set' in d) return { ok: false };
  }
  if (Array.isArray(value)) {
    const len = descs.length?.value;
    if (!Number.isSafeInteger(len) || len < 0 || len > 10000) return { ok: false };
    const keys = Object.keys(descs).filter((k) => k !== 'length');
    if (keys.length !== len) return { ok: false }; // sparse/추가 키 거부
    const out = [];
    for (let i = 0; i < len; i += 1) {
      if (!Object.prototype.hasOwnProperty.call(descs, String(i))) return { ok: false };
      const s = snapshot(descs[String(i)].value, depth + 1, seen);
      if (!s.ok) return { ok: false };
      out.push(s.value);
    }
    seen.delete(value);
    return { ok: true, value: out };
  }
  const proto = Object.getPrototypeOf(value);
  if (proto !== Object.prototype && proto !== null) return { ok: false };
  const out = {};
  for (const key of Object.keys(descs)) {
    const s = snapshot(descs[key].value, depth + 1, seen);
    if (!s.ok) return { ok: false };
    out[key] = s.value;
  }
  seen.delete(value);
  return { ok: true, value: out };
}

function exactKeys(obj, keys) {
  const ks = Object.keys(obj);
  return ks.length === keys.length && keys.every((k) => Object.prototype.hasOwnProperty.call(obj, k));
}

function isIntIn(v, lo, hi) { return Number.isSafeInteger(v) && v >= lo && v <= hi; }

export function validateCard(input) {
  const snap = snapshot(input);
  if (!snap.ok) return fail('polluted_input');
  const c = snap.value;
  if (!c || typeof c !== 'object' || Array.isArray(c)) return fail('not_object');
  if (!exactKeys(c, CARD_KEYS)) return fail('keys_mismatch');
  if (typeof c.id !== 'string' || !ID_RE.test(c.id)) return fail('bad_id');
  if (!ACTS.includes(c.act)) return fail('bad_act');
  if (typeof c.npcId !== 'string' || !NPC_ID_RE.test(c.npcId)) return fail('bad_npc_id');
  const npc = NPC_BY_ID.get(c.npcId);
  if (!npc) return fail('unregistered_npc');
  if (npc.act !== c.act) return fail('act_npc_mismatch');
  if (!MOODS.includes(c.mood)) return fail('bad_mood');
  if (c.portraitKey !== `npc/${c.npcId}/${c.mood}`) return fail('portrait_key_mismatch');
  if (!TRIGGERS.includes(c.trigger)) return fail('bad_trigger');
  if (!Array.isArray(c.lines) || c.lines.length !== CARD_LAYOUT.maxLines) return fail('lines_not_two');
  for (const line of c.lines) {
    if (typeof line !== 'string') return fail('line_not_string');
    const chars = [...line];
    if (chars.length < 1 || chars.length > CARD_LAYOUT.lineMaxChars) return fail('line_length');
    if (line !== line.trim() || line.includes('  ')) return fail('line_spacing');
    if (!LINE_RE.test(line)) return fail('line_not_korean');
  }
  if (c.lines[0] === c.lines[1]) return fail('lines_duplicate');
  if (!SKIP_FLAGS.includes(c.skip)) return fail('bad_skip_flag');
  if (CASUAL_TRIGGERS.has(c.trigger) && c.skip !== 'always') return fail('skip_policy_mismatch');
  if (STORY_TRIGGERS.has(c.trigger) && c.skip === 'always') return fail('skip_policy_mismatch');
  if (c.skip === 'never' && !(c.trigger === 'warning' && c.priority >= 90)) return fail('skip_never_not_allowed');
  const band = TRIGGER_BANDS[c.trigger];
  if (!isIntIn(c.priority, band.priority[0], band.priority[1])) return fail('priority_out_of_band');
  if (!isIntIn(c.cooldownSec, band.cooldownSec[0], band.cooldownSec[1])) return fail('cooldown_out_of_band');
  return { ok: true, card: c };
}

export function validateCatalog(input = DIALOGUE_CARDS) {
  const snap = snapshot(input);
  if (!snap.ok || !Array.isArray(snap.value)) return fail('polluted_input');
  const cards = snap.value;
  if (cards.length < 24 || cards.length > 200) return fail('catalog_size');
  const ids = new Set();
  const npcTrigger = new Set();
  const perAct = new Map(ACTS.map((a) => [a, 0]));
  const perNpc = new Map();
  const triggersSeen = new Set();
  for (const raw of cards) {
    const v = validateCard(raw);
    if (!v.ok) return fail(`invalid_card:${v.reason}`);
    const c = v.card;
    if (ids.has(c.id)) return fail('duplicate_id');
    ids.add(c.id);
    const nt = `${c.npcId}:${c.trigger}`;
    if (npcTrigger.has(nt)) return fail('duplicate_npc_trigger');
    npcTrigger.add(nt);
    perAct.set(c.act, perAct.get(c.act) + 1);
    perNpc.set(c.npcId, (perNpc.get(c.npcId) || 0) + 1);
    triggersSeen.add(c.trigger);
  }
  for (const act of ACTS) if (perAct.get(act) < 12) return fail('act_coverage');
  for (const npc of NPCS) if ((perNpc.get(npc.npcId) || 0) < 3) return fail('npc_coverage');
  for (const t of TRIGGERS) if (!triggersSeen.has(t)) return fail('trigger_coverage');
  return { ok: true, count: cards.length, perAct: Object.fromEntries(perAct) };
}

export function getCard(id) {
  if (typeof id !== 'string') return fail('bad_id');
  const c = CARD_BY_ID.get(id);
  if (!c) return fail('unknown_card');
  return { ok: true, card: { ...c, lines: c.lines.slice() } };
}

export function listCards(filter = {}) {
  const snap = snapshot(filter);
  if (!snap.ok || !snap.value || typeof snap.value !== 'object' || Array.isArray(snap.value)) return fail('polluted_input');
  const f = snap.value;
  if (!Object.keys(f).every((k) => ['act', 'npcId', 'trigger'].includes(k))) return fail('keys_mismatch');
  if ('act' in f && !ACTS.includes(f.act)) return fail('bad_act');
  if ('npcId' in f && !NPC_BY_ID.has(f.npcId)) return fail('unregistered_npc');
  if ('trigger' in f && !TRIGGERS.includes(f.trigger)) return fail('bad_trigger');
  const cards = DIALOGUE_CARDS
    .filter((c) => (!('act' in f) || c.act === f.act)
      && (!('npcId' in f) || c.npcId === f.npcId)
      && (!('trigger' in f) || c.trigger === f.trigger))
    .map((c) => ({ ...c, lines: c.lines.slice() }));
  return { ok: true, cards };
}

function skippableNow(cardObj, seenCount) {
  if (cardObj.skip === 'always') return true;
  if (cardObj.skip === 'never') return false;
  return seenCount >= 1; // after_first
}

// 카드 표시 계획: 막 해금 전이면 표시 거부, SKIP 가능 여부를 함께 반환
export function planShow(input) {
  const snap = snapshot(input);
  if (!snap.ok || !snap.value || typeof snap.value !== 'object' || Array.isArray(snap.value)) return fail('polluted_input');
  const q = snap.value;
  if (!exactKeys(q, ['cardId', 'seenCount', 'currentAct'])) return fail('keys_mismatch');
  if (!isIntIn(q.seenCount, 0, 100000)) return fail('bad_seen_count');
  if (!ACTS.includes(q.currentAct)) return fail('bad_act');
  const found = getCard(q.cardId);
  if (!found.ok) return found;
  const c = found.card;
  if (q.currentAct < c.act) return { ok: true, show: false, reason: 'act_locked', cardId: c.id };
  return {
    ok: true,
    show: true,
    cardId: c.id,
    act: c.act,
    npcId: c.npcId,
    portraitKey: c.portraitKey,
    lines: c.lines.slice(),
    anchor: CARD_LAYOUT.anchor,
    maxLines: CARD_LAYOUT.maxLines,
    skippable: skippableNow(c, q.seenCount),
    skipLabel: CARD_LAYOUT.skipButton.label,
    firstView: q.seenCount === 0,
  };
}

export function planSkip(input) {
  const snap = snapshot(input);
  if (!snap.ok || !snap.value || typeof snap.value !== 'object' || Array.isArray(snap.value)) return fail('polluted_input');
  const q = snap.value;
  if (!exactKeys(q, ['cardId', 'seenCount'])) return fail('keys_mismatch');
  if (!isIntIn(q.seenCount, 0, 100000)) return fail('bad_seen_count');
  const found = getCard(q.cardId);
  if (!found.ok) return found;
  const c = found.card;
  if (skippableNow(c, q.seenCount)) return { ok: true, allowed: true, cardId: c.id };
  return {
    ok: true,
    allowed: false,
    cardId: c.id,
    reason: c.skip === 'never' ? 'skip_never' : 'first_view_must_read',
  };
}

// 표시 큐 계획: 우선순위 내림차순(동률 id 오름차순), 중복 제거, 잠긴 막 제외, 상한 적용.
// 위조/미등록 카드가 하나라도 있으면 전체 거부(fail-closed).
export function planQueue(input) {
  const snap = snapshot(input);
  if (!snap.ok || !snap.value || typeof snap.value !== 'object' || Array.isArray(snap.value)) return fail('polluted_input');
  const q = snap.value;
  if (!exactKeys(q, ['cardIds', 'seenCounts', 'currentAct', 'maxCards'])) return fail('keys_mismatch');
  if (!Array.isArray(q.cardIds) || q.cardIds.length > 100) return fail('bad_card_ids');
  if (!q.seenCounts || typeof q.seenCounts !== 'object' || Array.isArray(q.seenCounts)) return fail('bad_seen_counts');
  if (!ACTS.includes(q.currentAct)) return fail('bad_act');
  if (!isIntIn(q.maxCards, 1, 10)) return fail('bad_max_cards');
  for (const [k, v] of Object.entries(q.seenCounts)) {
    if (!CARD_BY_ID.has(k)) return fail('unknown_card');
    if (!isIntIn(v, 0, 100000)) return fail('bad_seen_count');
  }
  const unique = [...new Set(q.cardIds)];
  const resolved = [];
  for (const id of unique) {
    const found = getCard(id);
    if (!found.ok) return found;
    if (found.card.act <= q.currentAct) resolved.push(found.card);
  }
  resolved.sort((a, b) => (b.priority - a.priority) || (a.id < b.id ? -1 : 1));
  const queue = resolved.slice(0, q.maxCards).map((c) => ({
    cardId: c.id,
    portraitKey: c.portraitKey,
    lines: c.lines.slice(),
    skippable: skippableNow(c, q.seenCounts[c.id] || 0),
  }));
  return { ok: true, queue, dropped: resolved.length - queue.length };
}
