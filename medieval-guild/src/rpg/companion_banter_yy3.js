// YY3 동료 영웅(여전사·여궁수·여마법사) 전투/탐험/마을 한글 대사 & 호감도 팩
// 순수 ES module · DOM/Math.random 없음 · 오염 입력 fail-closed(descriptor 스냅샷, getter 미실행)
// 숫자는 테스트 가설. 실제 대사 재생·호감도 저장·본편 통합·실기기는 미검증.

export const VERIFICATION_LEVELS = Object.freeze({
  data: 'module-qa-only',
  integration: 'unverified',
  device: 'unverified',
});

export const COMPANION_IDS = Object.freeze(['companion_sera', 'companion_ria', 'companion_elin']);
export const CLASS_IDS = Object.freeze(['warrior', 'ranger', 'mage']);
export const CONTEXTS = Object.freeze(['battle', 'explore', 'town']);
export const TRIGGERS = Object.freeze({
  battle: Object.freeze(['engage', 'boss', 'low_hp', 'victory']),
  explore: Object.freeze(['zone_enter', 'treasure', 'danger', 'rest']),
  town: Object.freeze(['greet', 'shop', 'inn', 'farewell']),
});
export const GIFT_IDS = Object.freeze([
  'gift_polished_oil', 'gift_silver_arrowhead', 'gift_mana_crystal',
  'gift_honey_cake', 'gift_herb_bundle', 'gift_old_book',
  'gift_salt_pouch', 'gift_ribbon', 'gift_spiced_wine',
]);
export const AFFINITY_MAX = 600;
export const AFFINITY_DAILY_CAP = 30;
export const AFFINITY_TIERS = Object.freeze([
  Object.freeze({ tier: 0, min: 0, nameKo: '낯섦' }),
  Object.freeze({ tier: 1, min: 50, nameKo: '동료' }),
  Object.freeze({ tier: 2, min: 150, nameKo: '신뢰' }),
  Object.freeze({ tier: 3, min: 300, nameKo: '유대' }),
  Object.freeze({ tier: 4, min: 500, nameKo: '맹세' }),
]);
export const AFFINITY_SOURCES = Object.freeze({
  gift_favorite: 15,
  gift_normal: 5,
  dialogue_choice: 3,
  quest_together: 10,
  rescue: 8,
});

export const COMPANIONS = Object.freeze([
  Object.freeze({
    id: 'companion_sera', nameKo: '세라', titleKo: '여전사', classId: 'warrior',
    personalityKo: '곧고 용감하며 동료를 앞장서 지킨다',
    favoriteGiftIds: Object.freeze(['gift_polished_oil', 'gift_spiced_wine']),
    dislikedGiftIds: Object.freeze(['gift_ribbon']),
  }),
  Object.freeze({
    id: 'companion_ria', nameKo: '리아', titleKo: '여궁수', classId: 'ranger',
    personalityKo: '장난스럽고 눈썰미가 좋으며 바람을 읽는다',
    favoriteGiftIds: Object.freeze(['gift_silver_arrowhead', 'gift_honey_cake']),
    dislikedGiftIds: Object.freeze(['gift_old_book']),
  }),
  Object.freeze({
    id: 'companion_elin', nameKo: '엘린', titleKo: '여마법사', classId: 'mage',
    personalityKo: '차분하고 호기심이 많으며 옛 기록을 아낀다',
    favoriteGiftIds: Object.freeze(['gift_mana_crystal', 'gift_old_book']),
    dislikedGiftIds: Object.freeze(['gift_spiced_wine']),
  }),
]);

// [companionId, context, trigger, minTier, text]
const RAW_LINES = [
  // 세라 (여전사)
  ['companion_sera','battle','engage',0,'앞은 내가 막을게, 뒤를 부탁해!'],
  ['companion_sera','battle','boss',0,'저놈이 우두머리야. 방패 뒤에 붙어!'],
  ['companion_sera','battle','low_hp',0,'아직 쓰러질 수 없어… 조금만 버텨 줘!'],
  ['companion_sera','battle','victory',0,'해냈어! 다들 무사해서 다행이야.'],
  ['companion_sera','explore','zone_enter',0,'새 지역이야. 발밑부터 조심하자.'],
  ['companion_sera','explore','treasure',0,'보물 상자다! 함정은 내가 먼저 확인할게.'],
  ['companion_sera','explore','danger',0,'멈춰, 저 앞 기운이 심상치 않아.'],
  ['companion_sera','explore','rest',0,'여기서 잠깐 쉬자. 경계는 내가 설게.'],
  ['companion_sera','town','greet',0,'왔구나. 오늘도 무사히 돌아왔네.'],
  ['companion_sera','town','shop',0,'무기 손질부터 하자. 날이 무뎌졌어.'],
  ['companion_sera','town','inn',0,'따뜻한 수프가 그리웠어. 앉자.'],
  ['companion_sera','town','farewell',0,'다음 길도 함께 가자. 약속이야.'],
  ['companion_sera','battle','engage',2,'네 곁이라면 백 번이고 앞장설게!'],
  ['companion_sera','explore','rest',2,'네 옆이면 어디든 마음이 놓여.'],
  ['companion_sera','town','greet',2,'기다렸어. 네 얼굴 보니 힘이 나네.'],
  ['companion_sera','town','greet',4,'내 검은 이제 네 것이기도 해. 끝까지 함께하자.'],
  // 리아 (여궁수)
  ['companion_ria','battle','engage',0,'표적 확인! 첫 화살은 내 거야.'],
  ['companion_ria','battle','boss',0,'우두머리 눈을 노릴게, 시간 벌어 줘!'],
  ['companion_ria','battle','low_hp',0,'아야야… 엄호 좀 해 줘, 금방 일어날게!'],
  ['companion_ria','battle','victory',0,'명중률 백 퍼센트! 봤지?'],
  ['companion_ria','explore','zone_enter',0,'바람 냄새가 달라졌어. 새 땅이야.'],
  ['companion_ria','explore','treasure',0,'반짝이는 거 찾았다! 역시 내 눈은 못 속여.'],
  ['companion_ria','explore','danger',0,'쉿, 발자국이 어지러워. 매복일지도 몰라.'],
  ['companion_ria','explore','rest',0,'나무 그늘 좋다. 간식 나눠 먹자.'],
  ['companion_ria','town','greet',0,'어이, 왔어? 오늘은 뭐 재미난 일 없어?'],
  ['companion_ria','town','shop',0,'화살촉 좋은 거 들어왔대. 구경 가자!'],
  ['companion_ria','town','inn',0,'꿀케이크 있으면 두 개는 먹을 수 있어.'],
  ['companion_ria','town','farewell',0,'또 봐! 늦으면 화살로 깨울 거야.'],
  ['companion_ria','battle','engage',2,'네 신호만 기다렸어. 쏜다!'],
  ['companion_ria','explore','zone_enter',2,'이 길, 너랑 걷는 게 제일 좋아.'],
  ['companion_ria','town','greet',2,'네 발소리는 멀리서도 알아듣겠어.'],
  ['companion_ria','town','greet',4,'내 화살은 언제나 네 편이야. 맹세할게.'],
  // 엘린 (여마법사)
  ['companion_elin','battle','engage',0,'마력을 모으겠어요. 잠시만 지켜 주세요.'],
  ['companion_elin','battle','boss',0,'강한 마력이에요. 결계를 펼칠게요!'],
  ['companion_elin','battle','low_hp',0,'집중이 흐트러져요… 도와주세요!'],
  ['companion_elin','battle','victory',0,'끝났네요. 기록해 둘 가치가 있는 전투였어요.'],
  ['companion_elin','explore','zone_enter',0,'이곳의 마력 흐름, 흥미롭네요.'],
  ['companion_elin','explore','treasure',0,'봉인된 상자예요. 주문부터 확인할게요.'],
  ['companion_elin','explore','danger',0,'위험해요. 저 문양은 저주의 흔적이에요.'],
  ['companion_elin','explore','rest',0,'잠시 명상할게요. 별이 잘 보이네요.'],
  ['companion_elin','town','greet',0,'오셨군요. 차 한잔 하시겠어요?'],
  ['companion_elin','town','shop',0,'마나 수정 재고가 있는지 물어볼게요.'],
  ['companion_elin','town','inn',0,'조용한 방이면 책 읽기 좋겠어요.'],
  ['companion_elin','town','farewell',0,'다음 만남까지 무사하시길 바라요.'],
  ['companion_elin','battle','engage',2,'당신과 함께라면 주문이 더 선명해져요.'],
  ['companion_elin','explore','zone_enter',2,'이 풍경을 당신과 봐서 기뻐요.'],
  ['companion_elin','town','greet',2,'기다리고 있었어요. 이야기가 쌓였답니다.'],
  ['companion_elin','town','greet',4,'제 마법과 마음, 모두 당신과 함께하겠어요.'],
];

export const BANTER_LINES = Object.freeze(RAW_LINES.map(([companionId, context, trigger, minTier, text], i) =>
  Object.freeze({ id: `banter_${companionId.slice(10)}_${context}_${trigger}_${minTier}_${i}`, companionId, context, trigger, minTier, text })));

// --- descriptor 스냅샷: getter를 실행하지 않고 데이터 프로퍼티만 읽는다 ---
function snapshot(value, depth = 0) {
  if (value === null || typeof value !== 'object') return { ok: true, value };
  if (depth > 6) return { ok: false };
  if (Array.isArray(value)) {
    const out = [];
    for (let i = 0; i < value.length; i++) {
      const d = Object.getOwnPropertyDescriptor(value, String(i));
      if (!d || !('value' in d)) return { ok: false }; // sparse·접근자 거부
      const s = snapshot(d.value, depth + 1);
      if (!s.ok) return { ok: false };
      out.push(s.value);
    }
    return { ok: true, value: out };
  }
  const proto = Object.getPrototypeOf(value);
  if (proto !== Object.prototype && proto !== null) return { ok: false };
  const out = {};
  for (const key of Object.keys(value)) {
    const d = Object.getOwnPropertyDescriptor(value, key);
    if (!d || !('value' in d)) return { ok: false };
    const s = snapshot(d.value, depth + 1);
    if (!s.ok) return { ok: false };
    out[key] = s.value;
  }
  return { ok: true, value: out };
}

const has = (list, v) => typeof v === 'string' && list.includes(v);
const isHangulText = (v, max = 80) =>
  typeof v === 'string' && v.length >= 2 && v.length <= max && /[가-힣]/.test(v) && !/[A-Za-z0-9]/.test(v);
const isIntIn = (v, lo, hi) => Number.isInteger(v) && v >= lo && v <= hi;

export function tierForAffinity(affinity) {
  if (!isIntIn(affinity, 0, AFFINITY_MAX)) return { ok: false, reason: 'affinity:out-of-range' };
  let cur = AFFINITY_TIERS[0];
  for (const t of AFFINITY_TIERS) if (affinity >= t.min) cur = t;
  return { ok: true, tier: cur.tier, nameKo: cur.nameKo };
}

export function validateCatalog(companions = COMPANIONS, lines = BANTER_LINES) {
  const cs = snapshot(companions); const ls = snapshot(lines);
  if (!cs.ok || !ls.ok) return { ok: false, errors: ['catalog:accessor-or-sparse'] };
  const errors = [];
  const comp = cs.value; const banter = ls.value;
  if (!Array.isArray(comp) || comp.length !== COMPANION_IDS.length) errors.push('companions:count');
  if (!Array.isArray(banter) || banter.length === 0) errors.push('lines:empty');
  if (errors.length) return { ok: false, errors };

  const seenComp = new Set();
  for (const c of comp) {
    if (!c || typeof c !== 'object') { errors.push('companion:not-object'); continue; }
    if (!has(COMPANION_IDS, c.id) || seenComp.has(c.id)) errors.push(`companion:id:${String(c.id)}`);
    seenComp.add(c.id);
    if (!has(CLASS_IDS, c.classId)) errors.push(`companion:class:${String(c.id)}`);
    if (!isHangulText(c.nameKo, 12) || !isHangulText(c.titleKo, 12) || !isHangulText(c.personalityKo, 60))
      errors.push(`companion:text:${String(c.id)}`);
    for (const key of ['favoriteGiftIds', 'dislikedGiftIds']) {
      if (!Array.isArray(c[key]) || c[key].length === 0 || c[key].some((g) => !has(GIFT_IDS, g)))
        errors.push(`companion:${key}:${String(c.id)}`);
    }
    if (Array.isArray(c.favoriteGiftIds) && Array.isArray(c.dislikedGiftIds) &&
        c.favoriteGiftIds.some((g) => c.dislikedGiftIds.includes(g)))
      errors.push(`companion:gift-overlap:${String(c.id)}`);
  }
  for (const id of COMPANION_IDS) if (!seenComp.has(id)) errors.push(`companion:missing:${id}`);

  const seenId = new Set(); const seenText = new Set(); const coverage = new Set();
  for (const l of banter) {
    if (!l || typeof l !== 'object') { errors.push('line:not-object'); continue; }
    if (typeof l.id !== 'string' || !l.id || seenId.has(l.id)) errors.push(`line:id:${String(l.id)}`);
    seenId.add(l.id);
    if (!has(COMPANION_IDS, l.companionId)) errors.push(`line:companion:${String(l.id)}`);
    if (!has(CONTEXTS, l.context) || !has(TRIGGERS[l.context] || [], l.trigger))
      errors.push(`line:trigger:${String(l.id)}`);
    if (!isIntIn(l.minTier, 0, 4)) errors.push(`line:minTier:${String(l.id)}`);
    if (!isHangulText(l.text)) errors.push(`line:text:${String(l.id)}`);
    if (seenText.has(l.text)) errors.push(`line:dup-text:${String(l.id)}`);
    seenText.add(l.text);
    if (l.minTier === 0) coverage.add(`${l.companionId}|${l.context}|${l.trigger}`);
  }
  // 기본 대사 커버리지: 동료×맥락×트리거 전부 minTier 0 존재
  for (const id of COMPANION_IDS)
    for (const ctx of CONTEXTS)
      for (const tr of TRIGGERS[ctx])
        if (!coverage.has(`${id}|${ctx}|${tr}`)) errors.push(`coverage:${id}:${ctx}:${tr}`);
  // 호감도 대사: 동료마다 minTier>=2 대사, 최고 등급(tier4) 대사 존재
  for (const id of COMPANION_IDS) {
    if (!banter.some((l) => l.companionId === id && l.minTier >= 2)) errors.push(`affinity-lines:${id}`);
    if (!banter.some((l) => l.companionId === id && l.minTier === 4)) errors.push(`tier4-line:${id}`);
  }
  return { ok: errors.length === 0, errors, companionCount: comp.length, lineCount: banter.length };
}

export function getCompanion(companionId) {
  if (!has(COMPANION_IDS, companionId)) return { ok: false, reason: 'companion:unregistered' };
  return { ok: true, companion: COMPANIONS.find((c) => c.id === companionId) };
}

export function listCompanions() {
  return { ok: true, companions: COMPANIONS.map((c) => ({ id: c.id, nameKo: c.nameKo, titleKo: c.titleKo, classId: c.classId })) };
}

// 결정론 대사 선택: 자격 있는 대사 중 가장 높은 minTier, rotationIndex로 순환
export function planBanter(input) {
  const s = snapshot(input);
  if (!s.ok || !s.value || typeof s.value !== 'object' || Array.isArray(s.value))
    return { ok: false, reason: 'input:invalid' };
  const { companionId, context, trigger, affinity, rotationIndex = 0 } = s.value;
  if (!has(COMPANION_IDS, companionId)) return { ok: false, reason: 'companion:unregistered' };
  if (!has(CONTEXTS, context)) return { ok: false, reason: 'context:unregistered' };
  if (!has(TRIGGERS[context], trigger)) return { ok: false, reason: 'trigger:unregistered-for-context' };
  const t = tierForAffinity(affinity);
  if (!t.ok) return t;
  if (!isIntIn(rotationIndex, 0, 1000000)) return { ok: false, reason: 'rotationIndex:out-of-range' };
  const eligible = BANTER_LINES.filter((l) =>
    l.companionId === companionId && l.context === context && l.trigger === trigger && l.minTier <= t.tier);
  if (eligible.length === 0) return { ok: false, reason: 'line:none-eligible' };
  const topTier = Math.max(...eligible.map((l) => l.minTier));
  const pool = eligible.filter((l) => l.minTier === topTier);
  const line = pool[rotationIndex % pool.length];
  return { ok: true, lineId: line.id, text: line.text, minTier: line.minTier, tier: t.tier, tierNameKo: t.nameKo };
}

// 호감도 획득 계획: 영수증 1회·중복 0·일일 상한·최대치 클램프·원자 저장 규격
export function planAffinityGain(input) {
  const s = snapshot(input);
  if (!s.ok || !s.value || typeof s.value !== 'object' || Array.isArray(s.value))
    return { ok: false, reason: 'input:invalid' };
  const { companionId, source, giftId, receiptId, claimedReceiptIds, currentAffinity, gainedToday } = s.value;
  const comp = getCompanion(companionId);
  if (!comp.ok) return comp;
  if (typeof source !== 'string' || !Object.prototype.hasOwnProperty.call(AFFINITY_SOURCES, source))
    return { ok: false, reason: 'source:unregistered' };
  if (typeof receiptId !== 'string' || receiptId.length < 4 || receiptId.length > 80)
    return { ok: false, reason: 'receiptId:invalid' };
  if (!Array.isArray(claimedReceiptIds) || claimedReceiptIds.some((r) => typeof r !== 'string'))
    return { ok: false, reason: 'claimedReceiptIds:invalid' };
  if (!isIntIn(currentAffinity, 0, AFFINITY_MAX)) return { ok: false, reason: 'currentAffinity:out-of-range' };
  if (!isIntIn(gainedToday, 0, AFFINITY_DAILY_CAP)) return { ok: false, reason: 'gainedToday:out-of-range' };

  let base = AFFINITY_SOURCES[source];
  if (source === 'gift_favorite' || source === 'gift_normal') {
    if (!has(GIFT_IDS, giftId)) return { ok: false, reason: 'giftId:unregistered' };
    const fav = comp.companion.favoriteGiftIds.includes(giftId);
    const dis = comp.companion.dislikedGiftIds.includes(giftId);
    if (source === 'gift_favorite' && !fav) return { ok: false, reason: 'gift:not-favorite' };
    if (source === 'gift_normal' && fav) return { ok: false, reason: 'gift:is-favorite' };
    if (dis) base = 0; // 싫어하는 선물은 호감도 0 (차감 없음 규격)
  } else if (giftId !== undefined) {
    return { ok: false, reason: 'giftId:not-applicable' };
  }

  const before = tierForAffinity(currentAffinity);
  if (claimedReceiptIds.includes(receiptId)) {
    return { ok: true, duplicate: true, applied: 0, affinity: currentAffinity,
      tier: before.tier, tierNameKo: before.nameKo, tierUp: false };
  }
  const applied = Math.max(0, Math.min(base, AFFINITY_DAILY_CAP - gainedToday, AFFINITY_MAX - currentAffinity));
  const affinity = currentAffinity + applied;
  const after = tierForAffinity(affinity);
  return {
    ok: true, duplicate: false, applied, affinity,
    tier: after.tier, tierNameKo: after.nameKo, tierUp: after.tier > before.tier,
    claimReceiptId: receiptId,
    atomicSaveWith: ['claimedReceiptIds', 'companionAffinity', 'affinityGainedToday'],
  };
}
