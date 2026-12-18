// 《잿빛 길드: 심연의 상인》 — 심연 부적(참) 격자 모듈 (MUSE, 블록 20)
// 디아블로2식 가방 부적: 6열 x 4행 격자에 소형 1x1 · 중형 1x2 ·
// 대형 1x3 부적을 세로로 배치하면 패시브 스탯이 활성화된다.
// 순수 함수만: 화면 접근·전역 난수 금지, 상태는 입력으로 받아 새
// 객체로 반환하고 입력은 절대 변형하지 않는다. 난수는 함수 rng() 또는
// { next() } 객체 양쪽 호환이며 rollCharm 에서만 소비한다.
//
// 닷 ACK 핵심:
// - 같은 고유 ID(uid) 중복 배치 차단: 이미 격자에 있는 uid 는 위치가
//   비어 있어도 다시 배치할 수 없다. unique 표시 부적은 uid 가 달라도
//   같은 templateId 를 두 개 활성화할 수 없다.
// - 제거 후 효과 잔존 없음: 패시브 합산은 매번 현재 placements 에서만
//   다시 계산한다. 별도 누적 카운터가 없으므로 제거하면 그 부적의
//   스탯은 합산에서 즉시 사라지고 차지하던 칸도 모두 비워진다.
// - 드롭률 상한은 기존 보너스 합산 기준: cappedDropRate() 가 부적
//   magicFind 에 장비·업적 등 기존 보너스(existingBonus, %p 단위)를
//   더한 뒤 상한을 적용한다. 부적만으로 상한을 계산하지 않는다.
//
// 좌표계: x = 열 0..5, y = 행 0..3. 부적은 너비 1칸 고정, 높이만큼
// 아래로 (x, y) ~ (x, y+height-1) 칸을 차지한다. 회전은 없다.
// 손상된 입력 격자(중복 uid·겹침·영역 밖·미지 크기)는 정규화 단계에서
// 먼저 온 배치만 남기고 나머지를 버리므로, 위조 상태로 스탯을 두 번
// 세는 경로는 없다. validateGrid() 로 손상 사유를 따로 확인할 수 있다.
// 단, sanitizeGrid() 는 미리보기/단위 UI용 정규화일 뿐 영속 복구가
// 아니다. 영속 가방·격자 검증/이동(validatePersistableState,
// transferCharmToGrid, returnCharmToBag, movePersistedCharm)은 실제
// 발급 ID(uid/dropId/instanceId)와 발급 레코드(templateId 포함)를
// 요구하고, 이동 전 저장본을 검증해 실패 시 원본을 그대로 보존한다.
// 손상 저장본의 복구는 recoverPersistableState() 명시 경로로만 한다.
//
// 수치는 테스트 가설이다. 본체 통합 시 부적을 가방에서 빼는 처리와
// 격자 placements 저장은 한 번에 이뤄져야 한다(같은 uid 가 가방과
// 격자에 동시에 남으면 안 된다). 이 모듈은 계산만 하고 지급하지 않는다.

export const GRID_WIDTH = 6;
export const GRID_HEIGHT = 4;
// 드롭률(magicFind) 합산 상한 %p. 기존 장비·업적 보너스 포함 기준.
export const MAGIC_FIND_CAP = 200;

const isPlainObject = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const num = (v, d = 0) => (typeof v === 'number' && Number.isFinite(v) ? v : d);

// rng: () => [0,1) 함수 또는 { next() } 객체. 잘못된 rng 는 null 을
// 반환해 rollCharm 이 실패로 끝나게 한다(전역 난수로 대체하지 않는다).
export function rngValue(rng) {
  const v = typeof rng === 'function'
    ? rng()
    : rng && typeof rng.next === 'function' ? rng.next() : NaN;
  return typeof v === 'number' && Number.isFinite(v) ? clamp(v, 0, 0.999999) : null;
}

// ── 부적 크기 ─────────────────────────────────────────────────────
// 너비는 전부 1칸, 높이만 다르다(소 1x1 · 중 1x2 · 대 1x3).
export const CHARM_SIZES = Object.freeze({
  small: Object.freeze({ size: 'small', label: '소형', width: 1, height: 1 }),
  medium: Object.freeze({ size: 'medium', label: '중형', width: 1, height: 2 }),
  large: Object.freeze({ size: 'large', label: '대형', width: 1, height: 3 }),
});

const SIZE_ALIASES = Object.freeze({
  small: 'small', s: 'small', '소': 'small', '소형': 'small',
  medium: 'medium', m: 'medium', '중': 'medium', '중형': 'medium',
  large: 'large', l: 'large', grand: 'large', '대': 'large', '대형': 'large',
});

export function normalizeSize(key) {
  if (typeof key === 'number') {
    return key === 1 ? 'small' : key === 2 ? 'medium' : key === 3 ? 'large' : null;
  }
  if (typeof key !== 'string') return null;
  return SIZE_ALIASES[key.trim().toLowerCase()] || null;
}

export function sizeInfo(key) {
  const size = normalizeSize(key);
  return size ? { ...CHARM_SIZES[size] } : null;
}

// ── 패시브 스탯 ───────────────────────────────────────────────────
// life 생명력 · mana 최대 마나 · moveSpeed 이동속도(%p) ·
// allResist 모든 저항(%p) · goldFind 골드 획득량(%p) ·
// magicFind 드롭률(%p). 부적 1개당 상한을 둬 위조 스탯을 막는다.
export const STAT_KEYS = Object.freeze([
  'life', 'mana', 'moveSpeed', 'allResist', 'goldFind', 'magicFind',
]);

export const CHARM_STAT_MAX = Object.freeze({
  life: 100, mana: 100, moveSpeed: 20, allResist: 30, goldFind: 100, magicFind: 100,
});

const STAT_ALIASES = Object.freeze({
  life: 'life', hp: 'life', maxHp: 'life', '생명력': 'life',
  mana: 'mana', mp: 'mana', maxMp: 'mana', '마나': 'mana',
  moveSpeed: 'moveSpeed', speed: 'moveSpeed', '이동속도': 'moveSpeed',
  allResist: 'allResist', resist: 'allResist', '모든저항': 'allResist', '저항': 'allResist',
  goldFind: 'goldFind', gold: 'goldFind', '골드': 'goldFind',
  magicFind: 'magicFind', dropRate: 'magicFind', drop: 'magicFind', '드롭률': 'magicFind',
});

export function emptyStats() {
  return { life: 0, mana: 0, moveSpeed: 0, allResist: 0, goldFind: 0, magicFind: 0 };
}

// 스탯 정규화: 알 수 없는 키·음수·비유한수·개당 상한 초과는 실패.
// 별칭 키가 겹치면 합산한 뒤 상한을 검사한다.
export function normalizeStats(input) {
  if (!isPlainObject(input)) return { ok: false, reason: 'invalid_stats', stats: emptyStats() };
  const stats = emptyStats();
  for (const [key, value] of Object.entries(input)) {
    const stat = STAT_ALIASES[key];
    if (!stat) return { ok: false, reason: 'unknown_stat', stats: emptyStats() };
    if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) {
      return { ok: false, reason: 'invalid_stats', stats: emptyStats() };
    }
    stats[stat] += value;
  }
  for (const stat of STAT_KEYS) {
    if (stats[stat] > CHARM_STAT_MAX[stat]) {
      return { ok: false, reason: 'stat_over_max', stats: emptyStats() };
    }
  }
  return { ok: true, reason: 'ok', stats };
}

// ── 부적 카탈로그 ─────────────────────────────────────────────────
// unique 부적은 격자에 같은 templateId 를 하나만 활성화할 수 있다.
const charm = (id, name, size, stats, desc, unique = false) => Object.freeze({
  id, name, size, width: 1, height: CHARM_SIZES[size].height,
  stats: Object.freeze({ ...emptyStats(), ...stats }), unique, desc,
});

export const CHARMS = Object.freeze([
  charm('ember_shard', '잿불 파편', 'small', { life: 12 },
    '따뜻하게 식지 않는 파편. 생명력이 오른다.'),
  charm('tide_shard', '조수 파편', 'small', { mana: 10 },
    '귀를 대면 파도 소리가 난다. 최대 마나가 오른다.'),
  charm('swift_shard', '질풍 파편', 'small', { moveSpeed: 3 },
    '주머니에서 계속 굴러다닌다. 이동속도가 오른다.'),
  charm('fortune_shard', '행운 파편', 'small', { goldFind: 5, magicFind: 5 },
    '동전 모양으로 닳았다. 골드와 드롭률이 조금 오른다.'),
  charm('guardian_tablet', '수호 석판', 'medium', { life: 20, allResist: 5 },
    '길드 문양이 새겨진 석판. 생명력과 모든 저항이 오른다.'),
  charm('sage_tablet', '현자 석판', 'medium', { mana: 18, magicFind: 6 },
    '읽을 수 없는 문자가 빛난다. 마나와 드롭률이 오른다.'),
  charm('merchant_tablet', '상인 석판', 'medium', { goldFind: 20, moveSpeed: 3 },
    '장부 귀퉁이를 찢어 만든 부적. 골드 획득량이 오른다.'),
  charm('abyss_heart', '심연의 심장', 'large', { life: 45, allResist: 10 },
    '아직 뛰고 있다. 하나만 품을 수 있다.', true),
  charm('gilded_monolith', '금빛 비석', 'large', { goldFind: 35, magicFind: 12 },
    '무겁지만 값어치를 한다. 골드와 드롭률이 크게 오른다.'),
  charm('storm_monolith', '폭풍 비석', 'large', { mana: 20, moveSpeed: 7, allResist: 8 },
    '바람이 비석을 맴돈다. 속도와 저항이 오른다.'),
]);

const CHARM_BY_ID = new Map(CHARMS.map((c) => [c.id, c]));

export function getCharm(id) {
  const found = typeof id === 'string' ? CHARM_BY_ID.get(id) : null;
  return found ? { ...found, stats: { ...found.stats } } : null;
}

export function listCharms(size) {
  const wanted = size === undefined ? null : normalizeSize(size);
  if (size !== undefined && !wanted) return [];
  return CHARMS
    .filter((c) => !wanted || c.size === wanted)
    .map((c) => ({ ...c, stats: { ...c.stats } }));
}

export function validateCharmData() {
  const errors = [];
  const seen = new Set();
  for (const c of CHARMS) {
    if (seen.has(c.id)) errors.push(`duplicate charm id: ${c.id}`);
    seen.add(c.id);
    if (!CHARM_SIZES[c.size]) errors.push(`unknown size: ${c.id}`);
    else if (c.height !== CHARM_SIZES[c.size].height || c.width !== 1) {
      errors.push(`size mismatch: ${c.id}`);
    }
    const norm = normalizeStats(c.stats);
    if (!norm.ok) errors.push(`invalid stats: ${c.id} (${norm.reason})`);
    if (STAT_KEYS.every((k) => (c.stats[k] || 0) === 0)) {
      errors.push(`empty stats: ${c.id}`);
    }
  }
  for (const size of Object.keys(CHARM_SIZES)) {
    if (!CHARMS.some((c) => c.size === size)) errors.push(`no charm for size: ${size}`);
  }
  return errors;
}

// ── 부적 입력 해석 ────────────────────────────────────────────────
// 입력 형태:
// - 'ember_shard' 카탈로그 id 문자열: 단위 UI 미리보기 호환 전용.
//   uid 는 템플릿 이름과 같지만 issued:false, persistent:false 라
//   영속 검증/이동 경로에서는 발급 레코드로 인정되지 않는다.
// - { templateId } 발급 ID 없는 레코드: 미리보기 전용(preview:true,
//   uid:null)이라 배치·저장 불가. assignDropId() 로 발급해야 한다.
// - { uid, templateId } 발급 레코드 (uid/dropId/instanceId 가 발급 ID)
// - { uid, templateId, stats } 굴림으로 스탯이 달라진 발급 레코드
// 미등록 templateId 는 size/stats 를 함께 넣어도 거부한다(unknown_charm).
// 커스텀 부적은 지원하지 않는다. 카탈로그 부적의 크기는 템플릿이 정한다.
// 영속 드롭은 저장된 발급 ID를 가진 레코드만 저장·이동할 수 있고,
// 무ID 굴림(uid:null, preview:true)은 미리보기 전용이라 배치·저장 불가다.
function uidOf(input) {
  if (isPlainObject(input) && 'uid' in input && input.uid === null) return null;
  const raw = isPlainObject(input)
    ? input.uid ?? input.dropId ?? input.instanceId ?? input.id ?? input.templateId ?? input.charmId
    : input;
  if (typeof raw === 'number' && Number.isFinite(raw)) return String(raw);
  return typeof raw === 'string' && raw.trim() ? raw.trim() : null;
}

export function resolveCharm(input) {
  const fail = (reason) => ({ ok: false, reason, charm: null });
  if (typeof input === 'string') {
    const template = CHARM_BY_ID.get(input.trim());
    if (!template) return fail('unknown_charm');
    return {
      ok: true, reason: 'ok',
      charm: {
        uid: template.id, dropId: template.id, preview: false,
        persistent: false, issued: false,
        templateId: template.id, name: template.name,
        size: template.size, width: 1, height: template.height,
        unique: template.unique, stats: { ...template.stats },
      },
    };
  }
  if (!isPlainObject(input)) return fail('unknown_charm');
  const templateId = typeof (input.templateId ?? input.charmId) === 'string'
    ? (input.templateId ?? input.charmId).trim()
    : typeof input.id === 'string' && CHARM_BY_ID.has(input.id.trim())
      ? input.id.trim() : null;
  const template = templateId ? CHARM_BY_ID.get(templateId) : null;
  // 발급 ID는 uid/dropId/instanceId 필드에 명시된 값만 인정한다.
  // templateId/charmId/id(템플릿 이름)로 uid 를 대신 만들지 않는다.
  const idFields = ['uid', 'dropId', 'instanceId']
    .filter((k) => k in input && input[k] !== undefined);
  const idValues = idFields.map((k) => (typeof input[k] === 'string'
    ? input[k].trim()
    : typeof input[k] === 'number' && Number.isFinite(input[k])
      ? String(input[k]) : null));
  const previewFlag = input.preview === true
    || idFields.some((k) => input[k] === null);

  const claimedSize = input.size !== undefined
    ? normalizeSize(input.size)
    : input.height !== undefined ? normalizeSize(input.height) : null;
  if ((input.size !== undefined || input.height !== undefined) && !claimedSize) {
    return fail('invalid_size');
  }
  if (input.width !== undefined && input.width !== 1) return fail('invalid_size');
  let stats = null;
  if (input.stats !== undefined) {
    const norm = normalizeStats(input.stats);
    if (!norm.ok) return fail(norm.reason);
    stats = norm.stats;
  }
  if (idFields.length > 0 && !previewFlag) {
    if (idValues.some((v) => !v)) return fail('invalid_id');
    if (new Set(idValues).size > 1) return fail('drop_id_conflict');
  }
  // 발급 ID가 없으면 미리보기다. 단, 템플릿조차 없는 입력은
  // 미리보기로도 해석할 수 없어 invalid_id 로 거부한다.
  const preview = previewFlag || idFields.length === 0;
  if (preview && !template) {
    return fail(templateId ? 'unknown_charm' : 'invalid_id');
  }
  const uid = preview ? null : idValues[0];
  // 미등록 템플릿은 size/stats 가 있어도 거부한다. 신뢰된 인벤토리의
  // 등록 템플릿/발급 레코드에서만 가져온다.
  if (!template) return fail('unknown_charm');
  if (claimedSize && claimedSize !== template.size) return fail('invalid_size');
  // 템플릿 이름을 uid 로 쓴 호환 입력은 발급 레코드가 아니다.
  const issued = !preview && !CHARM_BY_ID.has(uid);
  return {
    ok: true, reason: 'ok',
    charm: {
      uid, dropId: uid, preview, persistent: issued, issued,
      templateId: template.id,
      name: typeof input.name === 'string' && input.name ? input.name : template.name,
      size: template.size, width: 1, height: template.height,
      unique: template.unique, stats: stats || { ...template.stats },
    },
  };
}

// ── 영속 드롭 발급 ID ─────────────────────────────────────────────
// #77 과 같은 기준: 영속 드롭 ID 는 본체가 저장 카운터로 발급한다
// (drop_<saveId>_<counter>). 굴림 난수로 ID 를 만들지 않으므로 같은
// 템플릿·같은 난수라도 서로 다른 드롭이 충돌하지 않는다.
export function makeCharmDropId(saveId, counter) {
  const save = typeof saveId === 'string' ? saveId.trim() : '';
  if (!save || !Number.isInteger(counter) || counter < 0) return null;
  return `drop_${save}_${counter}`;
}
export const makeDropId = makeCharmDropId;

export function isPreviewCharm(charm) {
  return isPlainObject(charm)
    && (charm.preview === true || charm.uid === null || charm.dropId === null);
}

// 영속 발급 레코드 판정: uid/dropId/instanceId 에 명시된 발급 ID
// (템플릿 이름이 아니어야 함)와 명시된 등록 templateId 를 모두 가진
// 레코드만 인정한다. { templateId:'ember_shard' } 처럼 발급 ID 없는
// 레코드, 템플릿 이름을 ID 로 쓴 레코드, 문자열 호환 입력은 거부한다.
export function issuedIdOf(input) {
  if (!isPlainObject(input)) return null;
  const fields = ['uid', 'dropId', 'instanceId']
    .filter((k) => k in input && input[k] !== undefined);
  if (fields.length === 0) return null;
  const values = fields.map((k) => (typeof input[k] === 'string'
    ? input[k].trim() : null));
  if (values.some((v) => !v) || new Set(values).size > 1) return null;
  return CHARM_BY_ID.has(values[0]) ? null : values[0];
}

export function issuedRecordError(raw) {
  if (!isPlainObject(raw)) return 'invalid_record';
  if (raw.preview === true || raw.uid === null || raw.dropId === null) {
    return 'preview_charm';
  }
  const fields = ['uid', 'dropId', 'instanceId']
    .filter((k) => k in raw && raw[k] !== undefined);
  if (fields.length === 0) return 'missing_drop_id';
  const values = fields.map((k) => (typeof raw[k] === 'string'
    ? raw[k].trim() : null));
  if (values.some((v) => !v)) return 'invalid_drop_id';
  if (new Set(values).size > 1) return 'drop_id_conflict';
  if (CHARM_BY_ID.has(values[0])) return 'invalid_drop_id';
  const templateId = typeof (raw.templateId ?? raw.charmId) === 'string'
    ? (raw.templateId ?? raw.charmId).trim() : null;
  if (!templateId) return 'missing_template_id';
  if (!CHARM_BY_ID.has(templateId)) return 'unknown_charm';
  const resolved = resolveCharm(raw);
  if (!resolved.ok) return resolved.reason;
  if (resolved.charm.preview || !resolved.charm.issued) return 'missing_drop_id';
  return null;
}

export function isIssuedCharmRecord(raw) {
  return issuedRecordError(raw) === null;
}

// 발급 ID 보유 여부도 영속 기준이다: 템플릿 이름만으로는 false.
export function hasDropId(charm) {
  return isIssuedCharmRecord(charm);
}

// 미리보기 굴림에 발급 ID 를 붙여 영속 레코드로 만든다. 이미 발급된
// 레코드에 다른 ID 를 붙이려 하면 거부한다(같은 ID 재부착은 멱등).
export function assignDropId(charm, dropId) {
  const resolved = resolveCharm(charm);
  if (!resolved.ok) return { ok: false, reason: resolved.reason, charm: null };
  const id = typeof dropId === 'string' && dropId.trim() ? dropId.trim() : null;
  if (!id) return { ok: false, reason: 'invalid_id', charm: null };
  const current = resolved.charm;
  if (CHARM_BY_ID.has(id)) {
    return { ok: false, reason: 'invalid_drop_id', charm: null };
  }
  // 이미 발급된 레코드의 ID 교체만 거부한다. 미리보기와 템플릿 이름
  // 호환 입력(issued:false)에는 발급 ID를 붙일 수 있다.
  if (current.issued && current.uid !== id) {
    return { ok: false, reason: 'drop_id_conflict', charm: null };
  }
  return {
    ok: true, reason: current.uid === id ? 'already_assigned' : 'assigned',
    charm: {
      ...current, uid: id, dropId: id, preview: false,
      persistent: true, issued: true,
    },
  };
}

// ── 격자 상태 ─────────────────────────────────────────────────────
export function createGrid() {
  return { width: GRID_WIDTH, height: GRID_HEIGHT, placements: [] };
}
export const createTalentGrid = createGrid;

export function cellsFor(size, x, y) {
  const info = sizeInfo(size);
  if (!info || !Number.isInteger(x) || !Number.isInteger(y)) return [];
  return Array.from({ length: info.height }, (_, i) => ({ x, y: y + i }));
}

function placementFromRaw(raw) {
  if (!isPlainObject(raw)) return { ok: false, reason: 'invalid_placement' };
  const resolved = resolveCharm(raw);
  if (!resolved.ok) return { ok: false, reason: resolved.reason };
  if (resolved.charm.preview) return { ok: false, reason: 'preview_charm' };
  const { x, y } = raw;
  if (!Number.isInteger(x) || !Number.isInteger(y)) {
    return { ok: false, reason: 'invalid_position' };
  }
  const c = resolved.charm;
  if (x < 0 || x >= GRID_WIDTH || y < 0 || y + c.height > GRID_HEIGHT) {
    return { ok: false, reason: 'out_of_bounds' };
  }
  return { ok: true, placement: { ...c, x, y, stats: { ...c.stats } } };
}

// 손상 입력 정규화: 유효하고 겹치지 않는 배치만, 먼저 온 순서로 남긴다.
// 중복 uid·unique 템플릿 중복·겹침·영역 밖은 버려진다.
export function sanitizeGrid(grid) {
  const placements = [];
  const seenUid = new Set();
  const seenUniqueTemplate = new Set();
  const occupied = new Set();
  const rawList = isPlainObject(grid) && Array.isArray(grid.placements)
    ? grid.placements : [];
  for (const raw of rawList) {
    const parsed = placementFromRaw(raw);
    if (!parsed.ok) continue;
    const p = parsed.placement;
    if (seenUid.has(p.uid)) continue;
    if (p.unique && seenUniqueTemplate.has(p.templateId)) continue;
    const cells = cellsFor(p.size, p.x, p.y);
    if (cells.some((cell) => occupied.has(`${cell.x},${cell.y}`))) continue;
    seenUid.add(p.uid);
    if (p.unique) seenUniqueTemplate.add(p.templateId);
    cells.forEach((cell) => occupied.add(`${cell.x},${cell.y}`));
    placements.push(p);
  }
  return { width: GRID_WIDTH, height: GRID_HEIGHT, placements };
}

// 원본 격자의 손상 사유 목록. 정상 격자면 ok true, errors 빈 배열.
export function validateGrid(grid) {
  const errors = [];
  if (!isPlainObject(grid) || !Array.isArray(grid.placements)) {
    return { ok: false, errors: [{ index: -1, uid: null, reason: 'invalid_grid' }] };
  }
  const seenUid = new Set();
  const seenUniqueTemplate = new Set();
  const occupied = new Map();
  grid.placements.forEach((raw, index) => {
    const parsed = placementFromRaw(raw);
    if (!parsed.ok) {
      errors.push({ index, uid: uidOf(raw), reason: parsed.reason });
      return;
    }
    const p = parsed.placement;
    if (seenUid.has(p.uid)) errors.push({ index, uid: p.uid, reason: 'duplicate_id' });
    if (p.unique && seenUniqueTemplate.has(p.templateId)) {
      errors.push({ index, uid: p.uid, reason: 'duplicate_unique' });
    }
    const cells = cellsFor(p.size, p.x, p.y);
    if (cells.some((cell) => occupied.has(`${cell.x},${cell.y}`))) {
      errors.push({ index, uid: p.uid, reason: 'overlap' });
    }
    seenUid.add(p.uid);
    if (p.unique) seenUniqueTemplate.add(p.templateId);
    cells.forEach((cell) => occupied.set(`${cell.x},${cell.y}`, p.uid));
  });
  return { ok: errors.length === 0, errors };
}

export function listPlacements(grid) {
  return sanitizeGrid(grid).placements.map((p) => ({ ...p, stats: { ...p.stats } }));
}

export function findPlacement(grid, uid) {
  const key = uidOf(uid);
  if (!key) return null;
  const found = sanitizeGrid(grid).placements.find((p) => p.uid === key);
  return found ? { ...found, stats: { ...found.stats } } : null;
}

export function placementAt(grid, x, y) {
  if (!Number.isInteger(x) || !Number.isInteger(y)) return null;
  const found = sanitizeGrid(grid).placements.find(
    (p) => p.x === x && y >= p.y && y < p.y + p.height,
  );
  return found ? { ...found, stats: { ...found.stats } } : null;
}

// 행 우선 2차원 점유표: occupancy[y][x] = uid 또는 null.
export function occupancyGrid(grid) {
  const rows = Array.from({ length: GRID_HEIGHT }, () => Array(GRID_WIDTH).fill(null));
  for (const p of sanitizeGrid(grid).placements) {
    for (const cell of cellsFor(p.size, p.x, p.y)) rows[cell.y][cell.x] = p.uid;
  }
  return rows;
}

export function usedCellCount(grid) {
  return sanitizeGrid(grid).placements.reduce((sum, p) => sum + p.height, 0);
}

export function freeCellCount(grid) {
  return GRID_WIDTH * GRID_HEIGHT - usedCellCount(grid);
}

// ── 배치 / 제거 / 이동 ────────────────────────────────────────────
function parsePosition(x, y) {
  if (isPlainObject(x)) return { x: x.x, y: x.y };
  return { x, y };
}

function checkPlacement(placements, charmInfo, x, y) {
  if (!Number.isInteger(x) || !Number.isInteger(y)) return 'invalid_position';
  if (x < 0 || x >= GRID_WIDTH || y < 0 || y + charmInfo.height > GRID_HEIGHT) {
    return 'out_of_bounds';
  }
  if (placements.some((p) => p.uid === charmInfo.uid)) return 'duplicate_id';
  if (charmInfo.unique
    && placements.some((p) => p.unique && p.templateId === charmInfo.templateId)) {
    return 'duplicate_unique';
  }
  const occupied = new Set();
  for (const p of placements) {
    cellsFor(p.size, p.x, p.y).forEach((cell) => occupied.add(`${cell.x},${cell.y}`));
  }
  if (cellsFor(charmInfo.size, x, y).some((cell) => occupied.has(`${cell.x},${cell.y}`))) {
    return 'overlap';
  }
  return null;
}

export function canPlace(grid, charmInput, x, y) {
  const pos = parsePosition(x, y);
  const resolved = resolveCharm(charmInput);
  if (!resolved.ok) return { ok: false, reason: resolved.reason, cells: [] };
  if (resolved.charm.preview) return { ok: false, reason: 'preview_charm', cells: [] };
  const reason = checkPlacement(sanitizeGrid(grid).placements, resolved.charm, pos.x, pos.y);
  return {
    ok: !reason,
    reason: reason || 'ok',
    cells: reason ? [] : cellsFor(resolved.charm.size, pos.x, pos.y),
  };
}

// 배치 실패 시 격자는 무변경(정규화된 사본)으로 반환된다.
export function placeCharm(grid, charmInput, x, y) {
  const base = sanitizeGrid(grid);
  const pos = parsePosition(x, y);
  const resolved = resolveCharm(charmInput);
  if (!resolved.ok) return { ok: false, reason: resolved.reason, grid: base, placement: null };
  if (resolved.charm.preview) {
    return { ok: false, reason: 'preview_charm', grid: base, placement: null };
  }
  const reason = checkPlacement(base.placements, resolved.charm, pos.x, pos.y);
  if (reason) return { ok: false, reason, grid: base, placement: null };
  const placement = {
    ...resolved.charm, x: pos.x, y: pos.y, stats: { ...resolved.charm.stats },
  };
  return {
    ok: true, reason: 'placed',
    grid: { ...base, placements: [...base.placements, placement] },
    placement: { ...placement, stats: { ...placement.stats } },
  };
}

// 열을 먼저 채우는 순서(x 바깥, y 안쪽)로 첫 빈 자리를 찾는다.
export function findFirstFit(grid, size) {
  const info = sizeInfo(size);
  if (!info) return null;
  const placements = sanitizeGrid(grid).placements;
  const occupied = new Set();
  for (const p of placements) {
    cellsFor(p.size, p.x, p.y).forEach((cell) => occupied.add(`${cell.x},${cell.y}`));
  }
  for (let x = 0; x < GRID_WIDTH; x += 1) {
    for (let y = 0; y + info.height <= GRID_HEIGHT; y += 1) {
      if (cellsFor(info.size, x, y).every((cell) => !occupied.has(`${cell.x},${cell.y}`))) {
        return { x, y };
      }
    }
  }
  return null;
}

export function autoPlace(grid, charmInput) {
  const base = sanitizeGrid(grid);
  const resolved = resolveCharm(charmInput);
  if (!resolved.ok) return { ok: false, reason: resolved.reason, grid: base, placement: null };
  if (resolved.charm.preview) {
    return { ok: false, reason: 'preview_charm', grid: base, placement: null };
  }
  // 중복 검사는 자리 탐색보다 먼저: 빈자리가 있어도 중복은 차단한다.
  const dupReason = checkPlacement(base.placements, resolved.charm, 0, 0);
  if (dupReason === 'duplicate_id' || dupReason === 'duplicate_unique') {
    return { ok: false, reason: dupReason, grid: base, placement: null };
  }
  const spot = findFirstFit(base, resolved.charm.size);
  if (!spot) return { ok: false, reason: 'no_space', grid: base, placement: null };
  return placeCharm(base, resolved.charm, spot.x, spot.y);
}

// 제거: uid 문자열, { uid }, 또는 칸 좌표 { x, y } 로 지정한다.
// 제거된 부적이 차지하던 칸은 전부 비워지고 패시브 합산에서도 빠진다.
export function removeCharm(grid, target) {
  const base = sanitizeGrid(grid);
  let index = -1;
  let emptyReason = 'not_found';
  if (isPlainObject(target) && target.uid === undefined
    && target.instanceId === undefined && target.id === undefined
    && (target.x !== undefined || target.y !== undefined)) {
    emptyReason = 'empty_cell';
    if (Number.isInteger(target.x) && Number.isInteger(target.y)) {
      index = base.placements.findIndex(
        (p) => p.x === target.x && target.y >= p.y && target.y < p.y + p.height,
      );
    }
  } else {
    const key = uidOf(target);
    if (!key) return { ok: false, reason: 'invalid_id', grid: base, removed: null };
    index = base.placements.findIndex((p) => p.uid === key);
  }
  if (index < 0) return { ok: false, reason: emptyReason, grid: base, removed: null };
  const removed = base.placements[index];
  return {
    ok: true, reason: 'removed',
    grid: { ...base, placements: base.placements.filter((_, i) => i !== index) },
    removed: { ...removed, stats: { ...removed.stats } },
  };
}

export function removeCharmAt(grid, x, y) {
  return removeCharm(grid, { x, y });
}

// 이동은 원자적이다: 목적지가 막혀 있으면 원래 격자 그대로 반환한다.
// 자기 칸과 겹치는 이동(한 칸 아래 등)은 허용한다.
// 손상된 격자(범위 밖 좌표 등)에서는 정규화로 기존 부적을 조용히
// 버리며 성공하지 않는다: 이동 전 검증해 실패 시 원본 격자를 같은
// 참조로 보존한다. 복구는 recoverPersistableState() 명시 경로로만.
export function moveCharm(grid, uid, x, y) {
  const check = validateGrid(grid);
  if (!check.ok) {
    return {
      ok: false, reason: 'invalid_grid', errors: check.errors,
      grid, placement: null,
    };
  }
  const base = sanitizeGrid(grid);
  const pos = parsePosition(x, y);
  const key = uidOf(uid);
  const index = key ? base.placements.findIndex((p) => p.uid === key) : -1;
  if (index < 0) return { ok: false, reason: 'not_found', grid: base, placement: null };
  const current = base.placements[index];
  const others = base.placements.filter((_, i) => i !== index);
  const reason = checkPlacement(others, current, pos.x, pos.y);
  if (reason) return { ok: false, reason, grid: base, placement: null };
  const moved = { ...current, x: pos.x, y: pos.y, stats: { ...current.stats } };
  const placements = [...base.placements];
  placements[index] = moved;
  return {
    ok: true, reason: 'moved',
    grid: { ...base, placements },
    placement: { ...moved, stats: { ...moved.stats } },
  };
}

export function clearGrid() {
  return createGrid();
}

// ── 패시브 합산 ───────────────────────────────────────────────────
// 현재 placements 에서만 다시 계산한다. 제거된 부적의 효과는 남지 않는다.
export function sumPassiveStats(grid) {
  const totals = emptyStats();
  for (const p of sanitizeGrid(grid).placements) {
    for (const stat of STAT_KEYS) totals[stat] += num(p.stats[stat]);
  }
  return totals;
}

export function gridSummary(grid) {
  const clean = sanitizeGrid(grid);
  return {
    charmCount: clean.placements.length,
    usedCells: clean.placements.reduce((sum, p) => sum + p.height, 0),
    freeCells: GRID_WIDTH * GRID_HEIGHT
      - clean.placements.reduce((sum, p) => sum + p.height, 0),
    stats: sumPassiveStats(clean),
  };
}

// 기존 보너스 해석: 숫자(%p) 또는 { gear, achievement, ... } 분해 객체.
// 객체면 숫자 값들을 모두 더한다. 음수·비유한수는 0으로 클램프한다.
export function existingBonusOf(existingBonus) {
  if (typeof existingBonus === 'number') return Math.max(0, num(existingBonus));
  if (isPlainObject(existingBonus)) {
    return Object.values(existingBonus)
      .reduce((sum, v) => sum + Math.max(0, num(v)), 0);
  }
  return 0;
}

function charmMagicFindOf(input) {
  if (typeof input === 'number') return Math.max(0, num(input));
  if (isPlainObject(input) && Array.isArray(input.placements)) {
    return sumPassiveStats(input).magicFind;
  }
  if (isPlainObject(input)) {
    return Math.max(0, num(input.magicFind ?? input.dropRate));
  }
  return 0;
}

// 드롭률 상한 함수: 부적 보너스 + 기존 장비·업적 보너스를 합친 뒤
// 상한을 적용한다. input 은 격자·합산 스탯·숫자 중 하나,
// existingBonus 는 %p 숫자 또는 분해 객체, cap 기본값 MAGIC_FIND_CAP.
export function cappedDropRate(input, existingBonus = 0, cap = MAGIC_FIND_CAP) {
  const charmBonus = charmMagicFindOf(input);
  const existing = existingBonusOf(existingBonus);
  const limit = typeof cap === 'number' && Number.isFinite(cap) && cap >= 0
    ? cap : MAGIC_FIND_CAP;
  const totalBeforeCap = charmBonus + existing;
  const total = Math.min(totalBeforeCap, limit);
  return {
    charmBonus,
    existingBonus: existing,
    totalBeforeCap,
    total,
    cap: limit,
    capped: totalBeforeCap > limit,
    headroom: Math.max(0, limit - total),
  };
}
export const cappedMagicFind = cappedDropRate;

// 실효 패시브: magicFind 만 기존 보너스 합산 상한 값으로 교체하고,
// 부적 몫·기존 몫·상한 도달 여부를 함께 돌려준다.
export function effectivePassiveStats(grid, existingBonus = 0, cap = MAGIC_FIND_CAP) {
  const totals = sumPassiveStats(grid);
  const drop = cappedDropRate(totals.magicFind, existingBonus, cap);
  return {
    ...totals,
    magicFind: drop.total,
    magicFindFromCharms: drop.charmBonus,
    magicFindExisting: drop.existingBonus,
    magicFindBeforeCap: drop.totalBeforeCap,
    magicFindCap: drop.cap,
    magicFindCapped: drop.capped,
  };
}

// ── 부적 굴림 ─────────────────────────────────────────────────────
// 카탈로그에서 하나를 뽑아 스탯을 0.8~1.2배로 굴린다. rng 는 함수형과
// { next() } 양쪽 호환이며, 같은 수열이면 같은 결과가 나온다.
// 발급 ID(dropId/uid)를 주지 않은 굴림은 미리보기 전용이다:
// uid:null, preview:true 로 반환되며 배치·저장할 수 없다. 영속 드롭은
// 본체가 저장 카운터로 발급한 ID 를 opts.dropId 로 넘기거나, 굴림 뒤
// assignDropId() 로 붙여야 한다. 굴림 난수로 ID 를 만들지 않는다.
export function rollCharm(rng, opts = {}) {
  const options = isPlainObject(opts) ? opts : {};
  let pool = CHARMS;
  if (options.size !== undefined) {
    const size = normalizeSize(options.size);
    if (!size) return { ok: false, reason: 'invalid_size', charm: null };
    pool = CHARMS.filter((c) => c.size === size);
  }
  if (options.templateId !== undefined && !CHARM_BY_ID.has(options.templateId)) {
    return { ok: false, reason: 'unknown_charm', charm: null };
  }
  const pickRoll = rngValue(rng);
  if (pickRoll === null) return { ok: false, reason: 'invalid_rng', charm: null };
  const scaleRoll = rngValue(rng);
  const spareRoll = rngValue(rng);
  if (scaleRoll === null || spareRoll === null) {
    return { ok: false, reason: 'invalid_rng', charm: null };
  }
  const template = options.templateId
    ? CHARM_BY_ID.get(options.templateId)
    : pool[Math.min(pool.length - 1, Math.floor(pickRoll * pool.length))];
  if (options.size !== undefined && template.size !== normalizeSize(options.size)) {
    return { ok: false, reason: 'invalid_size', charm: null };
  }
  const scale = 0.8 + scaleRoll * 0.4;
  const stats = emptyStats();
  for (const stat of STAT_KEYS) {
    const base = template.stats[stat] || 0;
    if (base > 0) stats[stat] = Math.max(1, Math.round(base * scale));
  }
  const issuedId = uidOf(options);
  if (issuedId && CHARM_BY_ID.has(issuedId)) {
    return { ok: false, reason: 'invalid_drop_id', charm: null };
  }
  const preview = !issuedId;
  return {
    ok: true, reason: preview ? 'rolled_preview' : 'rolled',
    charm: {
      uid: issuedId, dropId: issuedId, preview, persistent: !preview,
      issued: !preview,
      contentKey: `${template.id}:${STAT_KEYS.map((k) => stats[k]).join(',')}`,
      templateId: template.id, name: template.name,
      size: template.size, width: 1, height: template.height,
      unique: template.unique, stats,
    },
  };
}

// ── 가방 → 격자 원자 이동 / 영속 검증 ─────────────────────────────
// 본체 경로는 신뢰된 인벤토리(가방)의 등록 템플릿·발급 레코드에서만
// 가져온다. 영속 검증/이동은 실제 발급 ID와 발급 레코드를 요구한다:
// { templateId:'ember_shard' } 뿐인 가방이나 템플릿 이름으로의 이동은
// 통과하지 못한다(단위 UI 미리보기 호환은 resolveCharm/placeCharm
// 쪽에만 남는다). 이동 전에는 저장본 전체를 검증하고, 범위 밖 좌표
// 등 검증 실패 시 성공으로 반환하지 않으며 입력 state 를 같은 참조로
// 보존한다(기존 부적이 조용히 사라지지 않는다). 손상 저장본 복구는
// recoverPersistableState() 별도 명시 경로로만 한다.
function bagKeyOf(state) {
  if (isPlainObject(state) && Array.isArray(state.bag)) return 'bag';
  if (isPlainObject(state) && Array.isArray(state.inventory)) return 'inventory';
  return null;
}

export function validatePersistableState(state) {
  const errors = [];
  const key = bagKeyOf(state);
  if (!key || !isPlainObject(state.grid) || !Array.isArray(state.grid.placements)) {
    return { ok: false, errors: [{ reason: 'invalid_state' }] };
  }
  const bagIds = new Set();
  state[key].forEach((raw) => {
    const err = issuedRecordError(raw);
    if (err) {
      errors.push({ where: 'bag', uid: issuedIdOf(raw) ?? uidOf(raw), reason: err });
      return;
    }
    const id = issuedIdOf(raw);
    if (bagIds.has(id)) errors.push({ where: 'bag', uid: id, reason: 'duplicate_id' });
    bagIds.add(id);
  });
  const gridCheck = validateGrid(state.grid);
  const strictErrs = state.grid.placements.map((raw) => issuedRecordError(raw));
  gridCheck.errors.forEach((e) => {
    // 발급 ID 없는 배치는 preview_charm 보다 정확한 사유로 한 번만 보고.
    if (e.reason === 'preview_charm' && strictErrs[e.index]) return;
    errors.push({ where: 'grid', ...e });
  });
  state.grid.placements.forEach((raw, index) => {
    const err = strictErrs[index];
    if (err) {
      errors.push({
        where: 'grid', index, uid: issuedIdOf(raw) ?? uidOf(raw), reason: err,
      });
      return;
    }
    const id = issuedIdOf(raw);
    // 가방과 격자에 같은 발급 ID가 동시에 있으면 이중 보유다.
    // 격자 내부 중복은 validateGrid 가 이미 보고한다.
    if (bagIds.has(id)) {
      errors.push({ where: 'grid', index, uid: id, reason: 'duplicate_id' });
    }
  });
  return { ok: errors.length === 0, errors };
}

// 이동 전 저장본 검증 게이트. 실패하면 호출자는 입력 state 를
// 같은 참조로 그대로 반환해야 한다.
function persistedGate(state) {
  const key = bagKeyOf(state);
  if (!key || !isPlainObject(state.grid)) {
    return { key: null, failure: { reason: 'invalid_state', errors: [{ reason: 'invalid_state' }] } };
  }
  const check = validatePersistableState(state);
  if (!check.ok) {
    return {
      key,
      failure: { reason: 'invalid_persisted_state', errors: check.errors },
    };
  }
  return { key, failure: null };
}

// 이동 대상 ID는 발급 ID 문자열 또는 발급 레코드에서만 가져온다.
// 템플릿 이름({ templateId } 등)으로는 이동할 수 없다.
function strictArgId(dropId) {
  if (typeof dropId === 'string' && dropId.trim()) return dropId.trim();
  if (isPlainObject(dropId)) return issuedIdOf(dropId);
  return null;
}

export function transferCharmToGrid(state, dropId, x, y) {
  const fail = (reason, errors) => ({
    ok: false, reason, ...(errors ? { errors } : {}), state, placement: null,
  });
  const gate = persistedGate(state);
  if (gate.failure) return fail(gate.failure.reason, gate.failure.errors);
  const key = gate.key;
  const id = strictArgId(dropId);
  if (!id) return fail('invalid_id');
  if (CHARM_BY_ID.has(id)) return fail('invalid_drop_id');
  const matches = state[key].filter((r) => issuedIdOf(r) === id);
  if (matches.length === 0) return fail('not_in_bag');
  if (matches.length > 1) return fail('duplicate_id');
  const resolved = resolveCharm(matches[0]);
  if (!resolved.ok) return fail(resolved.reason);
  if (resolved.charm.preview || !resolved.charm.issued) {
    return fail('missing_drop_id');
  }
  const placed = placeCharm(state.grid, resolved.charm, x, y);
  if (!placed.ok) return fail(placed.reason);
  const nextBag = state[key].filter((r) => issuedIdOf(r) !== id);
  return {
    ok: true, reason: 'transferred',
    state: { ...state, [key]: nextBag, grid: placed.grid },
    placement: placed.placement,
  };
}

export function returnCharmToBag(state, dropId) {
  const fail = (reason, errors) => ({
    ok: false, reason, ...(errors ? { errors } : {}), state, charm: null,
  });
  const gate = persistedGate(state);
  if (gate.failure) return fail(gate.failure.reason, gate.failure.errors);
  const key = gate.key;
  const id = strictArgId(dropId);
  if (!id) return fail('invalid_id');
  if (CHARM_BY_ID.has(id)) return fail('invalid_drop_id');
  if (state[key].some((r) => issuedIdOf(r) === id)) return fail('duplicate_id');
  const removed = removeCharm(state.grid, id);
  if (!removed.ok) return fail(removed.reason);
  const { x: _x, y: _y, ...charm } = removed.removed;
  return {
    ok: true, reason: 'returned',
    state: { ...state, [key]: [...state[key], charm], grid: removed.grid },
    charm,
  };
}

// 격자 안 영속 이동도 같은 게이트를 거친다: 저장본이 손상됐으면
// 다른 부적을 옮기며 기존 부적을 버리지 않고 원본을 보존한다.
export function movePersistedCharm(state, dropId, x, y) {
  const fail = (reason, errors) => ({
    ok: false, reason, ...(errors ? { errors } : {}), state, placement: null,
  });
  const gate = persistedGate(state);
  if (gate.failure) return fail(gate.failure.reason, gate.failure.errors);
  const id = strictArgId(dropId);
  if (!id) return fail('invalid_id');
  if (CHARM_BY_ID.has(id)) return fail('invalid_drop_id');
  const moved = moveCharm(state.grid, id, x, y);
  if (!moved.ok) return fail(moved.reason, moved.errors);
  return {
    ok: true, reason: 'moved',
    state: { ...state, grid: moved.grid },
    placement: moved.placement,
  };
}

// 명시적 복구 경로: 손상 저장본에서 발급 레코드·정상 좌표인 것만
// 남기고, 버린 항목을 dropped 에 사유와 함께 전부 보고한다.
// 발급 ID 없는 레코드에 ID를 지어내지 않으며(버리고 보고), 입력
// state 는 변형하지 않는다. 복구 결과는 validatePersistableState 를
// 통과하므로, 호출자가 dropped 를 확인한 뒤에만 저장해야 한다.
export function recoverPersistableState(state) {
  const key = bagKeyOf(state);
  if (!key || !isPlainObject(state.grid) || !Array.isArray(state.grid.placements)) {
    return { ok: false, reason: 'invalid_state', state, dropped: [] };
  }
  const dropped = [];
  const seen = new Set();
  const keptBag = [];
  state[key].forEach((raw) => {
    const err = issuedRecordError(raw);
    if (err) {
      dropped.push({ where: 'bag', uid: uidOf(raw), reason: err });
      return;
    }
    const id = issuedIdOf(raw);
    if (seen.has(id)) {
      dropped.push({ where: 'bag', uid: id, reason: 'duplicate_id' });
      return;
    }
    seen.add(id);
    keptBag.push(raw);
  });
  const keptPlacements = [];
  const seenUniqueTemplate = new Set();
  const occupied = new Set();
  state.grid.placements.forEach((raw) => {
    const err = issuedRecordError(raw);
    if (err) {
      dropped.push({ where: 'grid', uid: uidOf(raw), reason: err });
      return;
    }
    const parsed = placementFromRaw(raw);
    if (!parsed.ok) {
      dropped.push({ where: 'grid', uid: issuedIdOf(raw), reason: parsed.reason });
      return;
    }
    const p = parsed.placement;
    if (seen.has(p.uid)) {
      dropped.push({ where: 'grid', uid: p.uid, reason: 'duplicate_id' });
      return;
    }
    if (p.unique && seenUniqueTemplate.has(p.templateId)) {
      dropped.push({ where: 'grid', uid: p.uid, reason: 'duplicate_unique' });
      return;
    }
    const cells = cellsFor(p.size, p.x, p.y);
    if (cells.some((cell) => occupied.has(`${cell.x},${cell.y}`))) {
      dropped.push({ where: 'grid', uid: p.uid, reason: 'overlap' });
      return;
    }
    seen.add(p.uid);
    if (p.unique) seenUniqueTemplate.add(p.templateId);
    cells.forEach((cell) => occupied.add(`${cell.x},${cell.y}`));
    keptPlacements.push(p);
  });
  return {
    ok: true, reason: 'recovered',
    state: {
      ...state,
      [key]: keptBag,
      grid: { width: GRID_WIDTH, height: GRID_HEIGHT, placements: keptPlacements },
    },
    dropped,
  };
}
export const repairPersistableState = recoverPersistableState;
