// DDD9 — 1막 대장간 제작·강화·분해 비용/확률 순수 로직 팩
// 순수 ES module. DOM/Math.random 없음. 숫자는 테스트 가설이며 본편 통합·실기기 검증을 대체하지 않는다.
// 강화 추첨은 주입된 rng(함수 또는 {next()})만 사용하고, 잘못된 rng 출력에서는 비용을 차감하지 않는다.
// 영수증 키는 외부 receiptId를 받지 않고 내부에서 고정 생성한다.
// 특히 분해 키는 장비 UID 하나로 고정해, 새 영수증으로 같은 장비를 다시 분해하는 우회를 막는다.
export const VERIFICATION_LEVELS = Object.freeze({
  data: 'module-qa-only', integration: 'not-verified', device: 'not-verified',
});
export const GRADES = Object.freeze(['common', 'uncommon', 'rare', 'epic', 'legendary']);
export const SLOTS = Object.freeze(['weapon', 'offhand', 'helm', 'chest', 'gloves', 'boots', 'belt', 'ring', 'amulet']);
export const CLASSES = Object.freeze(['warrior', 'mage', 'rogue', 'ranger', 'any']);
export const MAX_ENHANCE = 10;
export const ENHANCE_CHECKPOINT = 5;
export const CAPS = Object.freeze({
  level: 30, smithLevel: 10, silver: 10000000, materialStack: 9999,
  materialCost: 999, recipeSilver: 1000000, itemLevel: 30, ledger: 1000,
});
// 목표 강화 단계(1..10)별 성공률(%). 단조 감소.
export const ENHANCE_RATES = Object.freeze([100, 95, 90, 85, 80, 70, 60, 50, 40, 30]);
const GRADE_SET = new Set(GRADES), SLOT_SET = new Set(SLOTS), CLASS_SET = new Set(CLASSES);
const GRADE_MULT = Object.freeze({ common: 1, uncommon: 2, rare: 4, epic: 8, legendary: 16 });
const ID_RE = /^[a-z][a-z0-9_]{2,47}$/;
const UID_RE = /^[A-Za-z0-9][A-Za-z0-9:_-]{2,63}$/;
const KO_RE = /^[가-힣][가-힣 ]{0,23}$/;

const M = (id, nameKo, tier) => Object.freeze({ id, nameKo, tier });
export const MATERIALS = Object.freeze([
  M('iron_ore', '철광석', 1),
  M('oak_wood', '참나무', 1),
  M('leather', '가죽', 1),
  M('steel_ingot', '강철 주괴', 2),
  M('blood_crystal', '피의 결정', 3),
  M('abyss_shard', '심연 파편', 4),
  M('protection_scroll', '강화 보호서', 3),
]);
const MATERIAL_IDS = MATERIALS.map((m) => m.id);
const MATERIAL_SET = new Set(MATERIAL_IDS);
const MATERIAL_BY_ID = new Map(MATERIALS.map((m) => [m.id, m]));

// R(id, 이름, 슬롯, 직업, 등급, 최소레벨, 대장장이레벨, 은화, 재료)
const R = (id, nameKo, slot, classId, grade, minLevel, smithLevel, silver, materials) => Object.freeze({
  id, nameKo, slot, classId, grade, minLevel, smithLevel, silver,
  materials: Object.freeze({ ...materials }),
});
export const RECIPES = Object.freeze([
  R('iron_sword', '철검', 'weapon', 'warrior', 'common', 1, 1, 60, { iron_ore: 4, oak_wood: 1 }),
  R('oak_staff', '참나무 지팡이', 'weapon', 'mage', 'common', 1, 1, 60, { oak_wood: 4, iron_ore: 1 }),
  R('ash_bow', '물푸레 활', 'weapon', 'ranger', 'common', 1, 1, 60, { oak_wood: 4, leather: 1 }),
  R('twin_daggers', '쌍단검', 'weapon', 'rogue', 'common', 1, 1, 70, { iron_ore: 3, leather: 2 }),
  R('iron_shield', '철 방패', 'offhand', 'warrior', 'uncommon', 4, 2, 180, { iron_ore: 6, oak_wood: 2 }),
  R('chain_chest', '사슬 흉갑', 'chest', 'any', 'uncommon', 5, 2, 260, { iron_ore: 8, leather: 2 }),
  R('leather_chest', '가죽 흉갑', 'chest', 'any', 'uncommon', 4, 2, 220, { leather: 8, iron_ore: 2 }),
  R('iron_helm', '철 투구', 'helm', 'any', 'uncommon', 5, 2, 190, { iron_ore: 5, leather: 1 }),
  R('steel_sword', '강철검', 'weapon', 'warrior', 'rare', 10, 4, 900, { steel_ingot: 4, iron_ore: 4, leather: 1 }),
  R('steel_boots', '강철 장화', 'boots', 'any', 'rare', 10, 4, 760, { steel_ingot: 3, leather: 4 }),
  R('blood_blade', '피의 칼날', 'weapon', 'any', 'epic', 15, 6, 3200, { steel_ingot: 4, blood_crystal: 3, leather: 2 }),
  R('abyss_amulet', '심연 목걸이', 'amulet', 'any', 'epic', 16, 7, 3600, { steel_ingot: 2, blood_crystal: 2, abyss_shard: 1 }),
]);
const RECIPE_BY_ID = new Map(RECIPES.map((r) => [r.id, r]));

// 등급별 분해 기본 반환 재료. 강화 보너스는 planDismantle에서 결정론으로 더한다.
export const DISMANTLE_YIELDS = Object.freeze({
  common: Object.freeze({ iron_ore: 2 }),
  uncommon: Object.freeze({ iron_ore: 3, leather: 1 }),
  rare: Object.freeze({ steel_ingot: 2, iron_ore: 2 }),
  epic: Object.freeze({ steel_ingot: 2, blood_crystal: 1 }),
  legendary: Object.freeze({ steel_ingot: 3, blood_crystal: 2, abyss_shard: 1 }),
});

// --- descriptor 전용 스냅샷 (getter 미실행, sparse/접근자 fail-closed) ---
function snapshotObject(input, allowedKeys) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return null;
  const proto = Object.getPrototypeOf(input);
  if (proto !== Object.prototype && proto !== null) return null;
  const out = {};
  for (const key of Reflect.ownKeys(input)) {
    if (typeof key !== 'string' || !allowedKeys.includes(key)) return null;
    const d = Object.getOwnPropertyDescriptor(input, key);
    if (!d || !('value' in d)) return null;
    out[key] = d.value;
  }
  return out;
}
function snapshotArray(input, maxLen) {
  if (!Array.isArray(input) || input.length > maxLen) return null;
  const out = [];
  for (let i = 0; i < input.length; i++) {
    const d = Object.getOwnPropertyDescriptor(input, String(i));
    if (!d || !('value' in d)) return null;
    out.push(d.value);
  }
  for (const key of Reflect.ownKeys(input)) {
    if (key !== 'length' && !/^(0|[1-9]\d*)$/.test(String(key))) return null;
  }
  return out;
}
const isInt = (v, lo, hi) => Number.isInteger(v) && v >= lo && v <= hi;
const fail = (reason) => Object.freeze({
  ok: false, reason, duplicate: false, silverCost: 0,
  materialCosts: Object.freeze({}), materialGains: Object.freeze({}),
  receiptKey: null, nextSilver: null, nextMaterials: null,
});

// 재료 맵 스냅샷. 등록 재료만, 정수 수량만 허용한다.
function snapshotMaterials(input, { allowZero = true } = {}) {
  const raw = snapshotObject(input, MATERIAL_IDS);
  if (!raw) return null;
  const out = {};
  for (const id of MATERIAL_IDS) {
    const v = raw[id] === undefined ? 0 : raw[id];
    if (!isInt(v, allowZero ? 0 : 0, CAPS.materialStack)) return null;
    out[id] = v;
  }
  return out;
}
function snapshotCosts(input) {
  const raw = snapshotObject(input, MATERIAL_IDS);
  if (!raw) return null;
  const keys = Object.keys(raw);
  if (keys.length === 0) return null;
  const out = {};
  for (const id of keys) {
    if (!isInt(raw[id], 1, CAPS.materialCost)) return null;
    out[id] = raw[id];
  }
  return out;
}
// 공통 장부: 타 시스템 영수증은 위조로 오판하지 않고 무시하되, 비문자열·sparse는 거부한다.
function snapshotLedger(input) {
  if (input === undefined) return [];
  const list = snapshotArray(input, CAPS.ledger);
  if (!list || list.some((v) => typeof v !== 'string' || v.length === 0 || v.length > 128)) return null;
  return list;
}
function snapshotWallet(input) {
  const w = snapshotObject(input, ['silver', 'materials', 'claimedReceiptIds']);
  if (!w || !isInt(w.silver, 0, CAPS.silver)) return null;
  const materials = snapshotMaterials(w.materials === undefined ? {} : w.materials);
  const ledger = snapshotLedger(w.claimedReceiptIds);
  if (!materials || !ledger) return null;
  return { silver: w.silver, materials, ledger };
}
function snapshotEquipment(input) {
  const e = snapshotObject(input, ['uid', 'grade', 'slot', 'itemLevel', 'enhanceLevel', 'equipped', 'questItem']);
  if (!e) return null;
  if (typeof e.uid !== 'string' || !UID_RE.test(e.uid)) return null;
  if (!GRADE_SET.has(e.grade) || !SLOT_SET.has(e.slot)) return null;
  if (!isInt(e.itemLevel, 1, CAPS.itemLevel)) return null;
  if (!isInt(e.enhanceLevel, 0, MAX_ENHANCE)) return null;
  if (e.equipped !== undefined && typeof e.equipped !== 'boolean') return null;
  if (e.questItem !== undefined && typeof e.questItem !== 'boolean') return null;
  return { ...e, equipped: e.equipped === true, questItem: e.questItem === true };
}
// 비용 차감 계획. 부족하면 null과 부족분을 돌려준다.
function planSpend(wallet, silverCost, costs) {
  if (wallet.silver < silverCost) return { error: 'silver-insufficient' };
  const next = { ...wallet.materials };
  for (const [id, qty] of Object.entries(costs)) {
    if (next[id] < qty) return { error: 'material-insufficient', materialId: id };
    next[id] -= qty;
  }
  return { nextSilver: wallet.silver - silverCost, nextMaterials: next };
}
// 새 영수증을 추가할 자리가 있는지 성공 반환 전에 검사한다.
// 장부가 가득 찬 상태에서 성공을 반환하면 다음 요청이 wallet-shape로 깨진다.
const ledgerFull = (wallet) => wallet.ledger.length >= CAPS.ledger;
const atomic = (receiptKey) => Object.freeze({
  receiptKey, saveTogether: Object.freeze(['silver', 'materials', 'equipment', 'receiptKey']),
  note: '은화·재료·장비 상태·영수증 키를 한 번에 저장해야 하며, 부분 저장은 금지한다.',
});

export function validateRecipe(input) {
  const r = snapshotObject(input, ['id', 'nameKo', 'slot', 'classId', 'grade',
    'minLevel', 'smithLevel', 'silver', 'materials']);
  if (!r) return fail('recipe-shape');
  if (typeof r.id !== 'string' || !ID_RE.test(r.id)) return fail('recipe-id');
  if (typeof r.nameKo !== 'string' || !KO_RE.test(r.nameKo)) return fail('recipe-name');
  if (!SLOT_SET.has(r.slot) || !CLASS_SET.has(r.classId) || !GRADE_SET.has(r.grade)) return fail('recipe-kind');
  // 1막 제작으로 전설을 만들 수 없다. 전설은 보스 드롭 전용이다.
  if (r.grade === 'legendary') return fail('legendary-not-craftable');
  if (!isInt(r.minLevel, 1, CAPS.level) || !isInt(r.smithLevel, 1, CAPS.smithLevel)) return fail('recipe-level');
  if (!isInt(r.silver, 0, CAPS.recipeSilver)) return fail('recipe-silver');
  const costs = snapshotCosts(r.materials);
  if (!costs) return fail('recipe-materials');
  // 등급이 높을수록 최소 레벨·대장장이 레벨 하한이 따라 올라간다.
  const gradeIdx = GRADES.indexOf(r.grade);
  if (r.minLevel < [1, 4, 10, 15][gradeIdx] || r.smithLevel < [1, 2, 4, 6][gradeIdx]) return fail('recipe-gate');
  // 심연 파편은 영웅 제작에만, 피의 결정은 희귀 이상에만 쓴다.
  if (costs.abyss_shard && r.grade !== 'epic') return fail('abyss-material-grade');
  if (costs.blood_crystal && gradeIdx < 2) return fail('blood-material-grade');
  if (costs.protection_scroll) return fail('protection-not-material');
  return Object.freeze({ ok: true, reason: null, duplicate: false });
}

export function validateCatalog(input = RECIPES) {
  const list = snapshotArray(input, 64);
  if (!list || list.length === 0) return fail('catalog-shape');
  const ids = new Set(), names = new Set(), slots = new Set(), classes = new Set();
  for (const item of list) {
    const v = validateRecipe(item);
    if (!v.ok) return v;
    const r = snapshotObject(item, ['id', 'nameKo', 'slot', 'classId', 'grade',
      'minLevel', 'smithLevel', 'silver', 'materials']);
    if (ids.has(r.id) || names.has(r.nameKo)) return fail('catalog-duplicate');
    ids.add(r.id); names.add(r.nameKo); slots.add(r.slot); classes.add(r.classId);
  }
  if (list === RECIPES || input === RECIPES) {
    // 정본 카탈로그는 무기 4직업과 방어구 슬롯을 모두 커버해야 한다.
    for (const c of ['warrior', 'mage', 'rogue', 'ranger']) {
      if (!RECIPES.some((r) => r.classId === c && r.slot === 'weapon')) return fail('catalog-class-weapon');
    }
    for (const s of ['weapon', 'offhand', 'chest', 'helm', 'boots', 'amulet']) {
      if (!slots.has(s)) return fail('catalog-slot-coverage');
    }
  }
  return Object.freeze({ ok: true, reason: null, duplicate: false, count: list.length });
}

export function getRecipe(id) {
  return typeof id === 'string' && RECIPE_BY_ID.has(id) ? RECIPE_BY_ID.get(id) : null;
}
export function listRecipes(filter = {}) {
  const f = snapshotObject(filter, ['slot', 'classId', 'grade', 'maxSmithLevel']);
  if (!f) return Object.freeze([]);
  if (f.slot !== undefined && !SLOT_SET.has(f.slot)) return Object.freeze([]);
  if (f.classId !== undefined && !CLASS_SET.has(f.classId)) return Object.freeze([]);
  if (f.grade !== undefined && !GRADE_SET.has(f.grade)) return Object.freeze([]);
  if (f.maxSmithLevel !== undefined && !isInt(f.maxSmithLevel, 1, CAPS.smithLevel)) return Object.freeze([]);
  return Object.freeze(RECIPES.filter((r) =>
    (f.slot === undefined || r.slot === f.slot)
    && (f.classId === undefined || r.classId === f.classId || r.classId === 'any')
    && (f.grade === undefined || r.grade === f.grade)
    && (f.maxSmithLevel === undefined || r.smithLevel <= f.maxSmithLevel)));
}

// 제작 계획. runId+레시피로 영수증·장비 UID를 내부 생성해 재전송 중복 제작을 막는다.
export function planCraft(input) {
  const req = snapshotObject(input, ['recipeId', 'runId', 'playerLevel', 'smithLevel', 'wallet']);
  if (!req) return fail('craft-shape');
  const recipe = getRecipe(req.recipeId);
  if (!recipe) return fail('recipe-unknown');
  if (typeof req.runId !== 'string' || !UID_RE.test(req.runId)) return fail('run-id');
  if (!isInt(req.playerLevel, 1, CAPS.level) || !isInt(req.smithLevel, 1, CAPS.smithLevel)) return fail('craft-level');
  if (req.playerLevel < recipe.minLevel) return fail('player-level-gate');
  if (req.smithLevel < recipe.smithLevel) return fail('smith-level-gate');
  const wallet = snapshotWallet(req.wallet);
  if (!wallet) return fail('wallet-shape');
  const receiptKey = `craft:${req.runId}:${recipe.id}`;
  if (wallet.ledger.includes(receiptKey)) {
    return Object.freeze({ ...fail('already-crafted'), duplicate: true, receiptKey });
  }
  if (ledgerFull(wallet)) return Object.freeze({ ...fail('save-capacity'), receiptKey });
  const spend = planSpend(wallet, recipe.silver, recipe.materials);
  if (spend.error) return Object.freeze({ ...fail(spend.error), receiptKey, materialId: spend.materialId ?? null });
  return Object.freeze({
    ok: true, reason: null, duplicate: false, receiptKey,
    equipmentUid: `eq:${req.runId}:${recipe.id}`,
    recipeId: recipe.id, grade: recipe.grade, slot: recipe.slot,
    silverCost: recipe.silver, materialCosts: recipe.materials,
    materialGains: Object.freeze({}),
    nextSilver: spend.nextSilver, nextMaterials: Object.freeze(spend.nextMaterials),
    atomicSave: atomic(receiptKey),
  });
}

// 강화 비용 조회(지급 없음). 등급 배율과 목표 단계로 결정론 산정한다.
export function quoteEnhance(grade, currentLevel) {
  if (!GRADE_SET.has(grade) || !isInt(currentLevel, 0, MAX_ENHANCE)) return null;
  if (currentLevel >= MAX_ENHANCE) return Object.freeze({ maxed: true, targetLevel: MAX_ENHANCE, ratePct: 0, silverCost: 0, materialCosts: Object.freeze({}) });
  const target = currentLevel + 1;
  const silverCost = 20 * target * target * GRADE_MULT[grade];
  const costs = {};
  if (target <= 3) costs.iron_ore = target;
  else if (target <= 6) { costs.steel_ingot = target - 2; costs.iron_ore = 2; }
  else if (target <= 8) { costs.steel_ingot = 3; costs.blood_crystal = target - 6; }
  else { costs.blood_crystal = 2; costs.abyss_shard = target - 8; }
  return Object.freeze({
    maxed: false, targetLevel: target, ratePct: ENHANCE_RATES[currentLevel],
    silverCost, materialCosts: Object.freeze(costs),
  });
}

// 강화 계획. 실패 시 +5 체크포인트 아래로는 떨어지지 않고, 보호서는 하락을 막을 때만 소비한다.
export function planEnhance(input) {
  const req = snapshotObject(input, ['equipment', 'attemptSeq', 'useProtection', 'wallet', 'rng']);
  if (!req) return fail('enhance-shape');
  const eq = snapshotEquipment(req.equipment);
  if (!eq) return fail('equipment-shape');
  if (eq.questItem) return fail('quest-item');
  if (!isInt(req.attemptSeq, 1, 100000)) return fail('attempt-seq');
  if (req.useProtection !== undefined && typeof req.useProtection !== 'boolean') return fail('protection-flag');
  const wallet = snapshotWallet(req.wallet);
  if (!wallet) return fail('wallet-shape');
  const quote = quoteEnhance(eq.grade, eq.enhanceLevel);
  if (!quote || quote.maxed) return fail('enhance-maxed');
  const receiptKey = `enhance:${eq.uid}:${req.attemptSeq}`;
  if (wallet.ledger.includes(receiptKey)) {
    return Object.freeze({ ...fail('already-attempted'), duplicate: true, receiptKey, enhanceLevel: eq.enhanceLevel });
  }
  if (ledgerFull(wallet)) return Object.freeze({ ...fail('save-capacity'), receiptKey });
  // rng는 descriptor 값으로만 취득한다(위 스냅샷에서 getter는 이미 거부됨).
  let roll;
  try {
    roll = typeof req.rng === 'function' ? req.rng()
      : (req.rng && typeof req.rng === 'object' && typeof req.rng.next === 'function' ? req.rng.next() : NaN);
  } catch { return fail('rng-error'); }
  if (typeof roll !== 'number' || !Number.isFinite(roll) || roll < 0 || roll >= 1) return fail('rng-invalid');
  const success = roll * 100 < quote.ratePct;
  const wouldDowngrade = !success && eq.enhanceLevel > ENHANCE_CHECKPOINT;
  const costs = { ...quote.materialCosts };
  let protectionUsed = false;
  if (wouldDowngrade && req.useProtection === true) {
    if (wallet.materials.protection_scroll < 1) return fail('protection-insufficient');
    costs.protection_scroll = 1;
    protectionUsed = true;
  }
  const spend = planSpend(wallet, quote.silverCost, costs);
  if (spend.error) return Object.freeze({ ...fail(spend.error), receiptKey, materialId: spend.materialId ?? null });
  const nextLevel = success ? quote.targetLevel
    : (wouldDowngrade && !protectionUsed ? eq.enhanceLevel - 1 : eq.enhanceLevel);
  return Object.freeze({
    ok: true, reason: null, duplicate: false, receiptKey, success, protectionUsed,
    ratePct: quote.ratePct, fromLevel: eq.enhanceLevel, enhanceLevel: nextLevel,
    silverCost: quote.silverCost, materialCosts: Object.freeze(costs),
    materialGains: Object.freeze({}),
    nextSilver: spend.nextSilver, nextMaterials: Object.freeze(spend.nextMaterials),
    atomicSave: atomic(receiptKey),
  });
}

// 분해 계획. 키가 장비 UID로 고정이라 새 영수증으로 재분해할 수 없다.
export function planDismantle(input) {
  const req = snapshotObject(input, ['equipment', 'wallet']);
  if (!req) return fail('dismantle-shape');
  const eq = snapshotEquipment(req.equipment);
  if (!eq) return fail('equipment-shape');
  if (eq.equipped) return fail('equipped-item');
  if (eq.questItem) return fail('quest-item');
  const wallet = snapshotWallet(req.wallet);
  if (!wallet) return fail('wallet-shape');
  const receiptKey = `dismantle:${eq.uid}`;
  if (wallet.ledger.includes(receiptKey)) {
    return Object.freeze({ ...fail('already-dismantled'), duplicate: true, receiptKey });
  }
  if (ledgerFull(wallet)) return Object.freeze({ ...fail('save-capacity'), receiptKey });
  const gains = { ...DISMANTLE_YIELDS[eq.grade] };
  // 강화 보너스: +3마다 강철 1, +8 이상이면 피의 결정 1 추가(결정론).
  const bonusSteel = Math.floor(eq.enhanceLevel / 3);
  if (bonusSteel > 0) gains.steel_ingot = (gains.steel_ingot ?? 0) + bonusSteel;
  if (eq.enhanceLevel >= 8) gains.blood_crystal = (gains.blood_crystal ?? 0) + 1;
  const next = { ...wallet.materials };
  for (const [id, qty] of Object.entries(gains)) {
    // 성공 반환 전에 저장 가능 여부를 검사한다(상한 초과면 지급 없이 거부).
    if (next[id] + qty > CAPS.materialStack) return Object.freeze({ ...fail('save-capacity'), receiptKey, materialId: id });
    next[id] += qty;
  }
  return Object.freeze({
    ok: true, reason: null, duplicate: false, receiptKey,
    removedEquipmentUid: eq.uid, grade: eq.grade, enhanceLevel: eq.enhanceLevel,
    silverCost: 0, materialCosts: Object.freeze({}),
    materialGains: Object.freeze(gains),
    nextSilver: wallet.silver, nextMaterials: Object.freeze(next),
    atomicSave: atomic(receiptKey),
  });
}

export function materialName(id) {
  return MATERIAL_SET.has(id) ? MATERIAL_BY_ID.get(id).nameKo : null;
}
