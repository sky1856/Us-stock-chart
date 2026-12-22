// YY10 — 초보 모험가용 한글 툴팁/로딩 팁/도감 가이드 30종 데이터
// 순수 ES module. DOM/Math.random 없음. 오염 입력 fail-closed.
// 숫자는 테스트 가설이며 본편 통합·실기기 표시는 미검증이다.

export const VERIFICATION_LEVELS = Object.freeze({
  data: 'module-qa-only',
  integration: 'not-verified',
  device: 'not-verified',
});

export const TIP_KINDS = Object.freeze(['tooltip', 'loading', 'codex']);
export const TIP_CATEGORIES = Object.freeze([
  'movement', 'combat', 'equipment', 'economy', 'quest',
  'dungeon', 'boss', 'party', 'save', 'exploration',
]);
export const KIND_COUNTS = Object.freeze({ tooltip: 10, loading: 10, codex: 10 });
export const LIMITS = Object.freeze({
  total: 30, titleMax: 20, bodyMax: 90, levelMin: 1, levelMax: 30,
  priorityMin: 1, priorityMax: 5, rotationMax: 10,
});

// kind: tooltip(화면 툴팁) / loading(로딩 팁) / codex(도감 가이드)
export const TUTORIAL_TIPS = Object.freeze([
  // tooltip 10
  { id: 'tip_move_stick', kind: 'tooltip', category: 'movement', titleKo: '이동하기', bodyKo: '왼쪽 스틱을 기울이면 영웅이 그 방향으로 걸어요. 끝까지 밀면 달립니다.', unlockLevel: 1, priority: 5 },
  { id: 'tip_attack_button', kind: 'tooltip', category: 'combat', titleKo: '기본 공격', bodyKo: '공격 버튼을 연속으로 누르면 세 단계 콤보가 이어져요.', unlockLevel: 1, priority: 5 },
  { id: 'tip_dodge_roll', kind: 'tooltip', category: 'combat', titleKo: '회피 구르기', bodyKo: '회피 중에는 잠깐 무적이 돼요. 보스의 큰 공격 예고가 보이면 굴러서 피하세요.', unlockLevel: 2, priority: 5 },
  { id: 'tip_skill_wheel', kind: 'tooltip', category: 'combat', titleKo: '스킬 사용', bodyKo: '스킬 버튼을 누르면 쿨다운이 돌아요. 회색일 때는 아직 쓸 수 없어요.', unlockLevel: 3, priority: 4 },
  { id: 'tip_equip_compare', kind: 'tooltip', category: 'equipment', titleKo: '장비 비교', bodyKo: '새 장비를 누르면 지금 장비와 능력치를 나란히 비교해 볼 수 있어요.', unlockLevel: 2, priority: 4 },
  { id: 'tip_potion_quick', kind: 'tooltip', category: 'combat', titleKo: '물약 마시기', bodyKo: '체력이 절반 아래로 떨어지면 물약 버튼이 반짝여요. 늦기 전에 마시세요.', unlockLevel: 1, priority: 5 },
  { id: 'tip_minimap_touch', kind: 'tooltip', category: 'exploration', titleKo: '전체 지도', bodyKo: '미니맵을 누르면 전체 지도가 열려 남은 몬스터와 포탈을 볼 수 있어요.', unlockLevel: 2, priority: 3 },
  { id: 'tip_quest_marker', kind: 'tooltip', category: 'quest', titleKo: '퀘스트 표시', bodyKo: '머리 위에 느낌표가 뜬 주민에게 말을 걸면 새 의뢰를 받을 수 있어요.', unlockLevel: 1, priority: 4 },
  { id: 'tip_boss_telegraph', kind: 'tooltip', category: 'boss', titleKo: '공격 예고', bodyKo: '바닥에 붉은 범위가 그려지면 곧 큰 공격이 와요. 범위 밖으로 나가세요.', unlockLevel: 5, priority: 5 },
  { id: 'tip_save_auto', kind: 'tooltip', category: 'save', titleKo: '자동 저장', bodyKo: '마을에 돌아오거나 던전을 마치면 자동으로 저장돼요.', unlockLevel: 1, priority: 3 },
  // loading 10
  { id: 'tip_salt_trade', kind: 'loading', category: 'economy', titleKo: '소금 거래', bodyKo: '소금은 마을마다 값이 달라요. 싼 곳에서 사서 비싼 곳에 팔면 은화가 늘어요.', unlockLevel: 3, priority: 3 },
  { id: 'tip_rumor_grade', kind: 'loading', category: 'economy', titleKo: '소문 듣기', bodyKo: '주점 소문은 등급이 높을수록 잘 맞아요. 고급 소문은 값이 비싸지만 정확해요.', unlockLevel: 4, priority: 3 },
  { id: 'tip_pack_small', kind: 'loading', category: 'dungeon', titleKo: '작은 무리부터', bodyKo: '몬스터는 작은 무리씩 나눠 상대하세요. 한꺼번에 몰리면 위험해요.', unlockLevel: 2, priority: 4 },
  { id: 'tip_elite_first', kind: 'loading', category: 'dungeon', titleKo: '정예 몬스터', bodyKo: '덩치가 큰 정예는 일반 몬스터보다 훨씬 강해요. 물약을 챙기고 도전하세요.', unlockLevel: 5, priority: 4 },
  { id: 'tip_boss_phase', kind: 'loading', category: 'boss', titleKo: '보스의 변화', bodyKo: '보스는 체력이 줄면 더 빨라지고 새 공격을 써요. 후반일수록 조심하세요.', unlockLevel: 8, priority: 4 },
  { id: 'tip_party_role', kind: 'loading', category: 'party', titleKo: '동료와 함께', bodyKo: '동료는 각자 잘하는 일이 달라요. 앞줄과 뒷줄을 나눠 세우면 안전해요.', unlockLevel: 6, priority: 3 },
  { id: 'tip_gear_grade', kind: 'loading', category: 'equipment', titleKo: '장비 등급', bodyKo: '장비는 등급이 높을수록 강해요. 전설 장비는 특별한 효과가 붙어요.', unlockLevel: 4, priority: 3 },
  { id: 'tip_forge_enhance', kind: 'loading', category: 'equipment', titleKo: '대장간 강화', bodyKo: '대장간에서 장비를 강화하면 공격력이 올라요. 재료가 모이면 들러 보세요.', unlockLevel: 5, priority: 3 },
  { id: 'tip_harbor_sail', kind: 'loading', category: 'quest', titleKo: '항구로 가는 길', bodyKo: '1막 보스를 물리치면 항구에서 배를 타고 다음 지역으로 갈 수 있어요.', unlockLevel: 10, priority: 2 },
  { id: 'tip_rest_inn', kind: 'loading', category: 'save', titleKo: '여관에서 쉬기', bodyKo: '여관에서 쉬면 체력과 마나가 모두 차요. 던전 출발 전에 들르세요.', unlockLevel: 1, priority: 3 },
  // codex 10
  { id: 'tip_codex_classes', kind: 'codex', category: 'party', titleKo: '네 가지 직업', bodyKo: '전사·마법사·도적·궁수 중 하나로 모험해요. 직업마다 스킬이 달라요.', unlockLevel: 1, priority: 4 },
  { id: 'tip_codex_arden', kind: 'codex', category: 'exploration', titleKo: '아르덴 성', bodyKo: '아르덴 성은 모험의 거점이에요. 길드와 대장간, 여관이 모여 있어요.', unlockLevel: 1, priority: 3 },
  { id: 'tip_codex_blood_lord', kind: 'codex', category: 'boss', titleKo: '피의 군주', bodyKo: '피의 군주는 1막의 보스예요. 내려찍기 예고 범위를 보고 피하세요.', unlockLevel: 8, priority: 4 },
  { id: 'tip_codex_status', kind: 'codex', category: 'combat', titleKo: '상태이상', bodyKo: '출혈·화상·빙결 같은 상태이상은 시간이 지나면 풀려요. 아이콘을 확인하세요.', unlockLevel: 6, priority: 3 },
  { id: 'tip_codex_currency', kind: 'codex', category: 'economy', titleKo: '은화와 소금', bodyKo: '은화는 가게에서 쓰고, 소금은 거래로 불릴 수 있는 상품이에요.', unlockLevel: 2, priority: 3 },
  { id: 'tip_codex_dungeon', kind: 'codex', category: 'dungeon', titleKo: '던전 진행', bodyKo: '던전은 구역을 하나씩 정리하며 나아가요. 잠긴 구역은 앞을 마쳐야 열려요.', unlockLevel: 3, priority: 3 },
  { id: 'tip_codex_quest_chain', kind: 'codex', category: 'quest', titleKo: '장편 퀘스트', bodyKo: '긴 퀘스트는 여러 단계로 이어져요. 앞 단계를 마쳐야 다음이 열립니다.', unlockLevel: 4, priority: 2 },
  { id: 'tip_codex_weather', kind: 'codex', category: 'exploration', titleKo: '날씨와 안개', bodyKo: '비가 오거나 안개가 짙으면 멀리 보기 어려워요. 미니맵을 자주 확인하세요.', unlockLevel: 5, priority: 2 },
  { id: 'tip_codex_bag', kind: 'codex', category: 'equipment', titleKo: '가방 정리', bodyKo: '가방이 가득 차면 새 아이템을 못 주워요. 안 쓰는 장비는 팔거나 분해하세요.', unlockLevel: 3, priority: 3 },
  { id: 'tip_codex_continue', kind: 'codex', category: 'save', titleKo: '이어하기', bodyKo: '게임을 다시 켜면 저장된 자리에서 이어할 수 있어요. 보상은 한 번만 받아요.', unlockLevel: 1, priority: 4 },
].map((t) => Object.freeze(t)));

const hasOwn = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
const ID_RE = /^tip_[a-z0-9_]+$/;
const HANGUL_RE = /[가-힣]/;
const LATIN_RE = /[A-Za-z]/;

// descriptor 스냅샷: 접근자(getter)는 실행하지 않고 거부한다.
function snapshot(value) {
  if (value === null || typeof value !== 'object') return null;
  if (Array.isArray(value)) {
    const out = new Array(value.length);
    for (let i = 0; i < value.length; i++) {
      const d = Object.getOwnPropertyDescriptor(value, i);
      if (!d || !hasOwn(d, 'value')) return null; // sparse/접근자 거부
      out[i] = d.value;
    }
    return out;
  }
  const proto = Object.getPrototypeOf(value);
  if (proto !== Object.prototype && proto !== null) return null;
  const out = {};
  for (const key of Object.getOwnPropertyNames(value)) {
    const d = Object.getOwnPropertyDescriptor(value, key);
    if (!d || !hasOwn(d, 'value')) return null;
    out[key] = d.value;
  }
  return out;
}

function isKoreanText(v, max) {
  return typeof v === 'string' && v.length >= 2 && v.length <= max
    && HANGUL_RE.test(v) && !LATIN_RE.test(v) && v.trim() === v;
}

const TIP_KEYS = ['id', 'kind', 'category', 'titleKo', 'bodyKo', 'unlockLevel', 'priority'];

export function validateTip(raw) {
  const errors = [];
  const tip = snapshot(raw);
  if (!tip || Array.isArray(tip)) return { ok: false, errors: ['tip:not-plain-object'] };
  for (const k of Object.keys(tip)) if (!TIP_KEYS.includes(k)) errors.push(`tip:unknown-key:${k}`);
  for (const k of TIP_KEYS) if (!hasOwn(tip, k)) errors.push(`tip:missing:${k}`);
  if (typeof tip.id !== 'string' || !ID_RE.test(tip.id)) errors.push('id:invalid');
  if (!TIP_KINDS.includes(tip.kind)) errors.push('kind:unregistered');
  if (!TIP_CATEGORIES.includes(tip.category)) errors.push('category:unregistered');
  if (!isKoreanText(tip.titleKo, LIMITS.titleMax)) errors.push('titleKo:invalid');
  if (!isKoreanText(tip.bodyKo, LIMITS.bodyMax)) errors.push('bodyKo:invalid');
  if (!Number.isInteger(tip.unlockLevel) || tip.unlockLevel < LIMITS.levelMin || tip.unlockLevel > LIMITS.levelMax) errors.push('unlockLevel:out-of-range');
  if (!Number.isInteger(tip.priority) || tip.priority < LIMITS.priorityMin || tip.priority > LIMITS.priorityMax) errors.push('priority:out-of-range');
  return { ok: errors.length === 0, errors };
}

export function validateCatalog(raw = TUTORIAL_TIPS) {
  const errors = [];
  const list = snapshot(raw);
  if (!Array.isArray(list)) return { ok: false, errors: ['catalog:not-array'] };
  if (list.length !== LIMITS.total) errors.push(`catalog:count:${list.length}`);
  const ids = new Set(); const titles = new Set(); const bodies = new Set();
  const kindCount = { tooltip: 0, loading: 0, codex: 0 };
  const categories = new Set();
  list.forEach((rawTip, i) => {
    const v = validateTip(rawTip);
    if (!v.ok) errors.push(`tip[${i}]:${v.errors.join(',')}`);
    const tip = snapshot(rawTip);
    if (!tip || Array.isArray(tip)) return;
    if (ids.has(tip.id)) errors.push(`id:duplicate:${tip.id}`); ids.add(tip.id);
    if (titles.has(tip.titleKo)) errors.push(`title:duplicate:${tip.titleKo}`); titles.add(tip.titleKo);
    if (bodies.has(tip.bodyKo)) errors.push('body:duplicate'); bodies.add(tip.bodyKo);
    if (hasOwn(kindCount, tip.kind)) kindCount[tip.kind]++;
    categories.add(tip.category);
  });
  for (const kind of TIP_KINDS) {
    if (kindCount[kind] !== KIND_COUNTS[kind]) errors.push(`kind-count:${kind}:${kindCount[kind]}`);
  }
  for (const cat of TIP_CATEGORIES) if (!categories.has(cat)) errors.push(`category:missing:${cat}`);
  return { ok: errors.length === 0, errors, count: list.length, kindCount };
}

export function getTip(id) {
  if (typeof id !== 'string' || !ID_RE.test(id)) return { ok: false, errors: ['id:invalid'] };
  const tip = TUTORIAL_TIPS.find((t) => t.id === id);
  if (!tip) return { ok: false, errors: ['id:unregistered'] };
  return { ok: true, tip: { ...tip } };
}

export function listTips(rawFilter = {}) {
  const filter = snapshot(rawFilter);
  if (!filter || Array.isArray(filter)) return { ok: false, errors: ['filter:not-plain-object'] };
  const errors = [];
  for (const k of Object.keys(filter)) {
    if (!['kind', 'category', 'maxLevel'].includes(k)) errors.push(`filter:unknown-key:${k}`);
  }
  if (hasOwn(filter, 'kind') && !TIP_KINDS.includes(filter.kind)) errors.push('filter:kind:unregistered');
  if (hasOwn(filter, 'category') && !TIP_CATEGORIES.includes(filter.category)) errors.push('filter:category:unregistered');
  if (hasOwn(filter, 'maxLevel') && (!Number.isInteger(filter.maxLevel) || filter.maxLevel < LIMITS.levelMin || filter.maxLevel > LIMITS.levelMax)) errors.push('filter:maxLevel:out-of-range');
  if (errors.length) return { ok: false, errors };
  const tips = TUTORIAL_TIPS
    .filter((t) => (!filter.kind || t.kind === filter.kind)
      && (!filter.category || t.category === filter.category)
      && (!filter.maxLevel || t.unlockLevel <= filter.maxLevel))
    .map((t) => ({ ...t }));
  return { ok: true, tips, count: tips.length };
}

// 로딩/툴팁 순환 계획: 본 팁(seenIds)은 뒤로, 우선순위 높은 순·레벨 낮은 순.
// 결정론 정렬만 사용(Math.random 없음). seenIds 위조(미등록/중복)는 거부.
export function planTipRotation(rawInput) {
  const input = snapshot(rawInput);
  if (!input || Array.isArray(input)) return { ok: false, errors: ['input:not-plain-object'] };
  const errors = [];
  for (const k of Object.keys(input)) {
    if (!['kind', 'level', 'count', 'seenIds'].includes(k)) errors.push(`input:unknown-key:${k}`);
  }
  if (!TIP_KINDS.includes(input.kind)) errors.push('kind:unregistered');
  if (!Number.isInteger(input.level) || input.level < LIMITS.levelMin || input.level > LIMITS.levelMax) errors.push('level:out-of-range');
  if (!Number.isInteger(input.count) || input.count < 1 || input.count > LIMITS.rotationMax) errors.push('count:out-of-range');
  const seenRaw = hasOwn(input, 'seenIds') ? snapshot(input.seenIds) : [];
  if (!Array.isArray(seenRaw)) errors.push('seenIds:not-array');
  const seen = new Set();
  if (Array.isArray(seenRaw)) {
    for (const id of seenRaw) {
      if (typeof id !== 'string' || !TUTORIAL_TIPS.some((t) => t.id === id)) errors.push(`seenIds:unregistered:${String(id)}`);
      else if (seen.has(id)) errors.push(`seenIds:duplicate:${id}`);
      else seen.add(id);
    }
  }
  if (errors.length) return { ok: false, errors };
  const pool = TUTORIAL_TIPS
    .filter((t) => t.kind === input.kind && t.unlockLevel <= input.level)
    .sort((a, b) => (seen.has(a.id) - seen.has(b.id))
      || (b.priority - a.priority)
      || (a.unlockLevel - b.unlockLevel)
      || a.id.localeCompare(b.id));
  const tips = pool.slice(0, input.count).map((t) => ({ ...t, seenBefore: seen.has(t.id) }));
  return { ok: true, tips, count: tips.length, poolCount: pool.length };
}
