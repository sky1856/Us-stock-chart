// XX5 — 4직업 세트 장비 6종 (2/4세트 보너스 + 한글 툴팁 + 고유 ID)
// 순수 ES module: DOM 없음, Math.random 없음, 입력→출력만.
// 숫자는 테스트 가설이며 본편 밸런스/장착 판정/실기기는 미검증이다.

export const VERIFICATION_LEVELS = Object.freeze({
  DATA: 'data-module-only',
  INTEGRATION: 'main-game-integration-unverified',
  DEVICE: 'real-device-unverified',
});

export const CLASS_IDS = Object.freeze(['warrior', 'mage', 'rogue', 'ranger']);
export const SET_CLASS_IDS = Object.freeze([...CLASS_IDS, 'all']);
export const SLOT_IDS = Object.freeze(['helm', 'chest', 'gloves', 'boots']);
export const GRADE_IDS = Object.freeze(['epic', 'legendary']);
export const SET_COUNT = 6;
export const PIECES_PER_SET = 4;
export const BONUS_TIERS = Object.freeze([2, 4]);

// OO1 스탯 상한과 동일 계열: 키별 상한을 넘는 값은 위조로 거부한다.
export const STAT_CAPS = Object.freeze({
  atk: 100, def: 100, hp: 1000, critPct: 20, critDmgPct: 50,
  movePct: 20, goldPct: 30, xpPct: 30,
});
const STAT_KEYS = Object.freeze(Object.keys(STAT_CAPS));
const HANGUL = /[가-힣]/;
const LATIN = /[A-Za-z]/;
const ID_RE = /^[a-z][a-z0-9_]{2,63}$/;

// ---- 오염 입력 방어: descriptor 스냅샷 (getter 미실행) ----
function snapshot(value, depth = 0) {
  if (depth > 6) return { ok: false };
  if (value === null || typeof value === 'number' || typeof value === 'string' || typeof value === 'boolean') {
    return { ok: true, value };
  }
  if (Array.isArray(value)) {
    const out = [];
    for (let i = 0; i < value.length; i++) {
      const d = Object.getOwnPropertyDescriptor(value, String(i));
      if (!d || !('value' in d)) return { ok: false }; // sparse/accessor 거부
      const s = snapshot(d.value, depth + 1);
      if (!s.ok) return { ok: false };
      out.push(s.value);
    }
    return { ok: true, value: out };
  }
  if (typeof value === 'object') {
    const proto = Object.getPrototypeOf(value);
    if (proto !== Object.prototype && proto !== null) return { ok: false };
    const out = {};
    for (const key of Object.keys(value)) {
      const d = Object.getOwnPropertyDescriptor(value, key);
      if (!d || !('value' in d)) return { ok: false }; // 던지는 getter 미실행 거부
      const s = snapshot(d.value, depth + 1);
      if (!s.ok) return { ok: false };
      out[key] = s.value;
    }
    return { ok: true, value: out };
  }
  return { ok: false };
}
const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const has = (obj, key) => Object.prototype.hasOwnProperty.call(obj, key);
function exactKeys(obj, keys) {
  const ks = Object.keys(obj);
  return ks.length === keys.length && keys.every((k) => has(obj, k));
}
function validStats(stats, { requirePositive = true } = {}) {
  if (!isObj(stats)) return false;
  const keys = Object.keys(stats);
  if (keys.length === 0) return false;
  let positive = false;
  for (const k of keys) {
    if (!STAT_KEYS.includes(k)) return false;
    const v = stats[k];
    if (typeof v !== 'number' || !Number.isFinite(v) || v < 0 || v > STAT_CAPS[k]) return false;
    if (v > 0) positive = true;
  }
  return !requirePositive || positive;
}
function validKoreanText(v, maxLen) {
  return typeof v === 'string' && v.length >= 2 && v.length <= maxLen
    && HANGUL.test(v) && !LATIN.test(v);
}

// ---- 데이터: 세트 6종 × 4부위 = 24종 ----
// 직업 전용 4종(warrior/mage/rogue/ranger 각 1) + 공용 2종(all).
function piece(setId, slot, name, grade, levelReq, stats, tooltip) {
  return Object.freeze({
    id: `${setId}_${slot}`, setId, slot, name, grade, levelReq,
    stats: Object.freeze(stats), tooltip,
  });
}
function setDef(id, classId, name, theme, bonus2, bonus4, pieces) {
  return Object.freeze({
    id, classId, name, theme,
    bonus2: Object.freeze(bonus2), bonus4: Object.freeze(bonus4),
    pieces: Object.freeze(pieces),
  });
}

export const SETS = Object.freeze([
  setDef('ashen_knight', 'warrior', '잿빛 기사단', '잿더미 속에서도 무너지지 않는 기사단의 갑주',
    { def: 18, hp: 160 }, { atk: 22, def: 14, hp: 240 },
    [
      piece('ashen_knight', 'helm', '잿빛 기사단 투구', 'epic', 18, { def: 14, hp: 90 }, '잿더미를 뒤집어쓴 투구. 시야는 좁아도 의지는 꺾이지 않는다.'),
      piece('ashen_knight', 'chest', '잿빛 기사단 흉갑', 'legendary', 18, { def: 26, hp: 180 }, '불탄 성벽의 철판을 덧댄 흉갑. 무게만큼 단단하다.'),
      piece('ashen_knight', 'gloves', '잿빛 기사단 장갑', 'epic', 18, { atk: 10, def: 8 }, '검자루를 놓치지 않게 거칠게 다듬은 장갑.'),
      piece('ashen_knight', 'boots', '잿빛 기사단 장화', 'epic', 18, { def: 10, movePct: 4 }, '진흙과 재를 헤치고 나아가기 위한 장화.'),
    ]),
  setDef('abyss_sage', 'mage', '심연 현자', '심연을 들여다본 자만이 입는 예복',
    { atk: 20, critPct: 6 }, { atk: 26, critDmgPct: 24, hp: 120 },
    [
      piece('abyss_sage', 'helm', '심연 현자 후드', 'epic', 18, { atk: 12, hp: 60 }, '얼굴을 가린 후드 아래로 주문이 맴돈다.'),
      piece('abyss_sage', 'chest', '심연 현자 예복', 'legendary', 18, { atk: 18, def: 10, hp: 110 }, '깊은 물빛 실로 짠 예복. 마력이 스며든다.'),
      piece('abyss_sage', 'gloves', '심연 현자 장갑', 'epic', 18, { atk: 11, critPct: 4 }, '손끝에서 불꽃이 튀는 것을 막아 주는 장갑.'),
      piece('abyss_sage', 'boots', '심연 현자 신발', 'epic', 18, { movePct: 6, hp: 70 }, '소리 없이 물 위를 걷는 듯한 가벼운 신발.'),
    ]),
  setDef('shadow_blade', 'rogue', '그림자 칼날', '그림자 속에서만 빛나는 암살자의 복장',
    { critPct: 8, movePct: 6 }, { atk: 20, critPct: 7, critDmgPct: 28 },
    [
      piece('shadow_blade', 'helm', '그림자 칼날 복면', 'epic', 18, { critPct: 5, hp: 55 }, '눈만 드러낸 복면. 이름은 남기지 않는다.'),
      piece('shadow_blade', 'chest', '그림자 칼날 가죽갑옷', 'legendary', 18, { atk: 14, def: 12, critPct: 4 }, '칼날이 스쳐도 찢어지지 않는 검은 가죽갑옷.'),
      piece('shadow_blade', 'gloves', '그림자 칼날 장갑', 'epic', 18, { atk: 12, critDmgPct: 12 }, '단검을 거꾸로 쥐기 좋게 재단한 장갑.'),
      piece('shadow_blade', 'boots', '그림자 칼날 장화', 'epic', 18, { movePct: 8, def: 6 }, '발소리가 그림자보다 늦게 도착하는 장화.'),
    ]),
  setDef('thorn_warden', 'ranger', '가시 숲지기', '저주받은 숲을 지키는 순찰자의 장비',
    { atk: 16, movePct: 7 }, { atk: 22, critPct: 8, hp: 150 },
    [
      piece('thorn_warden', 'helm', '가시 숲지기 두건', 'epic', 18, { atk: 10, critPct: 3 }, '가시덤불 색으로 물들인 두건. 숲에 숨기 좋다.'),
      piece('thorn_warden', 'chest', '가시 숲지기 조끼', 'legendary', 18, { atk: 15, def: 14, hp: 120 }, '나무껍질과 가죽을 겹친 조끼. 화살을 막아 낸다.'),
      piece('thorn_warden', 'gloves', '가시 숲지기 장갑', 'epic', 18, { atk: 11, critDmgPct: 10 }, '시위를 당기는 손가락만 드러낸 장갑.'),
      piece('thorn_warden', 'boots', '가시 숲지기 장화', 'epic', 18, { movePct: 9, def: 7 }, '뿌리와 돌을 피해 달리기 위한 장화.'),
    ]),
  setDef('salt_guardian', 'all', '소금 수호자', '소금길 상단을 지키는 호위병의 장비',
    { def: 15, goldPct: 10 }, { def: 16, hp: 260, goldPct: 12 },
    [
      piece('salt_guardian', 'helm', '소금 수호자 투구', 'epic', 14, { def: 12, hp: 80 }, '소금 결정이 박힌 투구. 상단의 표식이 새겨져 있다.'),
      piece('salt_guardian', 'chest', '소금 수호자 흉갑', 'epic', 14, { def: 22, hp: 150 }, '소금 포대를 나르며 단련된 몸을 감싸는 흉갑.'),
      piece('salt_guardian', 'gloves', '소금 수호자 장갑', 'epic', 14, { atk: 8, goldPct: 6 }, '동전을 세기 편하게 손바닥을 얇게 만든 장갑.'),
      piece('salt_guardian', 'boots', '소금 수호자 장화', 'epic', 14, { def: 9, movePct: 5 }, '소금밭을 오래 걸어도 발이 상하지 않는 장화.'),
    ]),
  setDef('harbor_explorer', 'all', '항구 탐험가', '2막 항구를 누비는 탐험가의 장비',
    { xpPct: 12, movePct: 5 }, { atk: 14, xpPct: 14, hp: 180 },
    [
      piece('harbor_explorer', 'helm', '항구 탐험가 모자', 'epic', 20, { hp: 75, xpPct: 5 }, '바닷바람에 날아가지 않게 끈을 단 모자.'),
      piece('harbor_explorer', 'chest', '항구 탐험가 외투', 'legendary', 20, { def: 16, hp: 140, xpPct: 6 }, '소금기와 비를 막아 주는 두꺼운 외투.'),
      piece('harbor_explorer', 'gloves', '항구 탐험가 장갑', 'epic', 20, { atk: 9, critPct: 3 }, '밧줄을 잡아도 손이 쓸리지 않는 장갑.'),
      piece('harbor_explorer', 'boots', '항구 탐험가 장화', 'epic', 20, { movePct: 7, def: 8 }, '젖은 부두에서도 미끄러지지 않는 장화.'),
    ]),
]);

export const ITEMS = Object.freeze(SETS.flatMap((s) => s.pieces.map((p) => Object.freeze({
  ...p, classId: s.classId, setName: s.name,
}))));

// ---- 검증 ----
export function validateItem(raw) {
  const s = snapshot(raw);
  if (!s.ok || !isObj(s.value)) return { ok: false, errors: ['item:not-plain-object'] };
  const it = s.value;
  const errors = [];
  if (!exactKeys(it, ['id', 'setId', 'slot', 'name', 'grade', 'levelReq', 'stats', 'tooltip'])) errors.push('item:keys');
  if (typeof it.id !== 'string' || !ID_RE.test(it.id)) errors.push('item:id');
  if (typeof it.setId !== 'string' || !ID_RE.test(it.setId)) errors.push('item:setId');
  if (typeof it.id === 'string' && typeof it.setId === 'string' && typeof it.slot === 'string'
      && it.id !== `${it.setId}_${it.slot}`) errors.push('item:id-set-slot-mismatch');
  if (!SLOT_IDS.includes(it.slot)) errors.push('item:slot');
  if (!validKoreanText(it.name, 40)) errors.push('item:name');
  if (!validKoreanText(it.tooltip, 120)) errors.push('item:tooltip');
  if (!GRADE_IDS.includes(it.grade)) errors.push('item:grade');
  if (!Number.isInteger(it.levelReq) || it.levelReq < 1 || it.levelReq > 60) errors.push('item:levelReq');
  if (!validStats(it.stats)) errors.push('item:stats');
  return { ok: errors.length === 0, errors };
}

export function validateSet(raw) {
  const s = snapshot(raw);
  if (!s.ok || !isObj(s.value)) return { ok: false, errors: ['set:not-plain-object'] };
  const st = s.value;
  const errors = [];
  if (!exactKeys(st, ['id', 'classId', 'name', 'theme', 'bonus2', 'bonus4', 'pieces'])) errors.push('set:keys');
  if (typeof st.id !== 'string' || !ID_RE.test(st.id)) errors.push('set:id');
  if (!SET_CLASS_IDS.includes(st.classId)) errors.push('set:classId');
  if (!validKoreanText(st.name, 40)) errors.push('set:name');
  if (!validKoreanText(st.theme, 80)) errors.push('set:theme');
  if (!validStats(st.bonus2)) errors.push('set:bonus2');
  if (!validStats(st.bonus4)) errors.push('set:bonus4');
  if (!Array.isArray(st.pieces) || st.pieces.length !== PIECES_PER_SET) {
    errors.push('set:pieces-count');
  } else {
    const slots = new Set();
    for (const p of st.pieces) {
      const v = validateItem(p);
      if (!v.ok) errors.push(...v.errors);
      if (isObj(p)) {
        if (p.setId !== st.id) errors.push('set:piece-setId');
        if (slots.has(p.slot)) errors.push('set:piece-slot-duplicate');
        slots.add(p.slot);
      }
    }
    for (const slot of SLOT_IDS) if (!slots.has(slot)) errors.push(`set:piece-slot-missing:${slot}`);
  }
  return { ok: errors.length === 0, errors };
}

export function validateCatalog(raw = SETS) {
  const s = snapshot(raw);
  if (!s.ok || !Array.isArray(s.value)) return { ok: false, errors: ['catalog:not-array'] };
  const sets = s.value;
  const errors = [];
  if (sets.length !== SET_COUNT) errors.push('catalog:set-count');
  const setIds = new Set();
  const itemIds = new Set();
  const dedicated = new Set();
  for (const st of sets) {
    const v = validateSet(st);
    if (!v.ok) errors.push(...v.errors);
    if (!isObj(st)) continue;
    if (setIds.has(st.id)) errors.push('catalog:set-id-duplicate');
    setIds.add(st.id);
    if (CLASS_IDS.includes(st.classId)) dedicated.add(st.classId);
    if (Array.isArray(st.pieces)) {
      for (const p of st.pieces) {
        if (isObj(p)) {
          if (itemIds.has(p.id)) errors.push('catalog:item-id-duplicate');
          itemIds.add(p.id);
        }
      }
    }
  }
  for (const c of CLASS_IDS) if (!dedicated.has(c)) errors.push(`catalog:class-missing:${c}`);
  return { ok: errors.length === 0, errors };
}

// ---- 조회 ----
export function getSet(setId) {
  if (typeof setId !== 'string' || !ID_RE.test(setId)) return null;
  return SETS.find((s) => s.id === setId) ?? null;
}
export function getItem(itemId) {
  if (typeof itemId !== 'string' || !ID_RE.test(itemId)) return null;
  return ITEMS.find((i) => i.id === itemId) ?? null;
}
export function listSets(rawFilter = {}) {
  const s = snapshot(rawFilter);
  if (!s.ok || !isObj(s.value)) return null;
  const f = s.value;
  if (!Object.keys(f).every((k) => k === 'classId')) return null;
  if (has(f, 'classId') && !SET_CLASS_IDS.includes(f.classId)) return null;
  return SETS.filter((st) => !has(f, 'classId') || st.classId === f.classId || st.classId === 'all');
}

// ---- 세트 보너스 계획 (순수 함수) ----
// equippedItemIds: 장착 중인 아이템 ID 목록. 위조/중복/타 직업 전용/같은 슬롯 중복은 거부.
export function planSetBonus(raw) {
  const s = snapshot(raw);
  if (!s.ok || !isObj(s.value)) return { ok: false, errors: ['plan:not-plain-object'] };
  const input = s.value;
  const errors = [];
  if (!exactKeys(input, ['classId', 'equippedItemIds'])) errors.push('plan:keys');
  if (!CLASS_IDS.includes(input.classId)) errors.push('plan:classId');
  if (!Array.isArray(input.equippedItemIds) || input.equippedItemIds.length > SLOT_IDS.length) {
    errors.push('plan:equippedItemIds');
  }
  if (errors.length) return { ok: false, errors };

  const seenIds = new Set();
  const seenSlots = new Set();
  const counts = new Map();
  for (const id of input.equippedItemIds) {
    if (typeof id !== 'string' || seenIds.has(id)) return { ok: false, errors: ['plan:item-duplicate'] };
    seenIds.add(id);
    const item = getItem(id);
    if (!item) return { ok: false, errors: [`plan:item-unknown:${String(id)}`] };
    if (item.classId !== 'all' && item.classId !== input.classId) {
      return { ok: false, errors: ['plan:class-mismatch'] };
    }
    if (seenSlots.has(item.slot)) return { ok: false, errors: ['plan:slot-duplicate'] };
    seenSlots.add(item.slot);
    counts.set(item.setId, (counts.get(item.setId) ?? 0) + 1);
  }

  const activeSets = [];
  const totalBonus = {};
  const tooltipLines = [];
  for (const st of SETS) {
    const count = counts.get(st.id) ?? 0;
    if (count === 0) continue;
    const tiers = BONUS_TIERS.filter((t) => count >= t);
    const bonus = {};
    for (const t of tiers) {
      const src = t === 2 ? st.bonus2 : st.bonus4;
      for (const [k, v] of Object.entries(src)) {
        bonus[k] = (bonus[k] ?? 0) + v;
        totalBonus[k] = (totalBonus[k] ?? 0) + v;
      }
    }
    activeSets.push({ setId: st.id, name: st.name, count, tiers, bonus });
    tooltipLines.push(`${st.name} ${count}부위 착용 중`);
    if (tiers.includes(2)) tooltipLines.push('2세트 보너스 적용 중');
    if (tiers.includes(4)) tooltipLines.push('4세트 보너스 적용 중');
  }
  return { ok: true, classId: input.classId, activeSets, totalBonus, tooltipLines };
}
