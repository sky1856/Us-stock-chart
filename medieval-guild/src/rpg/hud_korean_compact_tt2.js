// TT2 — 한글 전용 컴팩트 HUD 표기 데이터 (순수 데이터/팩토리, DOM 없음)
// 보스·정예·드롭 아이템 이름에서 긴 영어 부제를 빼고, 모바일 시야를
// 확보하는 짧은 한글 단축명 + 컴팩트 표기 규격을 제공한다.
// 숫자(글자수/폭 상한)는 테스트 가설이며 실제 HUD 렌더·실기기 미검증.

export const VERIFICATION_LEVELS = Object.freeze({
  data: 'catalog/validation logic only',
  integration: 'not verified: main HUD wiring',
  device: 'not verified: real iPhone Safari render/legibility',
});

export const HUD_KINDS = Object.freeze(['boss', 'elite', 'drop']);

// 종류별 컴팩트 규격: 단축명은 상한 이내, 표시 폭(한글=2, 공백/숫자=1) 상한 이내.
export const COMPACT_SPEC = Object.freeze({
  boss: Object.freeze({ maxShortChars: 6, maxShortWidth: 12, maxFullChars: 12 }),
  elite: Object.freeze({ maxShortChars: 7, maxShortWidth: 14, maxFullChars: 14 }),
  drop: Object.freeze({ maxShortChars: 9, maxShortWidth: 18, maxFullChars: 16 }),
});

// 모바일 폭(px) 가설: 이보다 좁으면 단축명, 넓으면 전체명 사용.
export const MOBILE_COMPACT_MAX_PX = 430;

const HANGUL_RE = /[가-힣]/;
const LATIN_RE = /[A-Za-z]/;
// 한글·숫자·공백·가운뎃점만 허용 (영어 부제/이모지/제어문자 거부)
const ALLOWED_NAME_RE = /^[가-힣0-9 ]+(?:·[가-힣0-9 ]+)*$/;
const ID_RE = /^[a-z][a-z0-9_]*$/;

function freezeEntry(e) { return Object.freeze({ ...e }); }

// id는 본편 대조가 확인된 보스(blood_lord/fallen_archbishop/abyss_avatar)를
// 우선 사용하고, 나머지는 표준 데이터 가설로 표기한다.
export const HUD_ENTRIES = Object.freeze([
  // 보스
  freezeEntry({ id: 'blood_lord', kind: 'boss', fullName: '피의 군주', shortName: '피군주' }),
  freezeEntry({ id: 'fallen_archbishop', kind: 'boss', fullName: '타락 대주교', shortName: '대주교' }),
  freezeEntry({ id: 'abyss_avatar', kind: 'boss', fullName: '심연의 화신', shortName: '심연화신' }),
  freezeEntry({ id: 'harbor_warden', kind: 'boss', fullName: '항구의 파수꾼', shortName: '파수꾼' }),
  // 정예
  freezeEntry({ id: 'blood_knight_elite', kind: 'elite', fullName: '피빛 기사', shortName: '피빛기사' }),
  freezeEntry({ id: 'catacomb_wraith_elite', kind: 'elite', fullName: '카타콤 망령', shortName: '망령' }),
  freezeEntry({ id: 'salt_cultist_elite', kind: 'elite', fullName: '소금 광신도', shortName: '광신도' }),
  freezeEntry({ id: 'reef_brute_elite', kind: 'elite', fullName: '암초 거한', shortName: '암초거한' }),
  // 드롭 아이템
  freezeEntry({ id: 'drop_blood_sword', kind: 'drop', fullName: '피의 대검', shortName: '피대검' }),
  freezeEntry({ id: 'drop_salt_armor', kind: 'drop', fullName: '소금 결정 갑옷', shortName: '소금갑옷' }),
  freezeEntry({ id: 'drop_abyss_staff', kind: 'drop', fullName: '심연 지팡이', shortName: '심연봉' }),
  freezeEntry({ id: 'drop_coral_daggers', kind: 'drop', fullName: '산호 쌍단검', shortName: '산호단검' }),
  freezeEntry({ id: 'drop_tide_bow', kind: 'drop', fullName: '조수 장궁', shortName: '조수궁' }),
  freezeEntry({ id: 'drop_warden_cape', kind: 'drop', fullName: '파수꾼 망토', shortName: '파수망토' }),
]);

const ENTRY_KEYS = Object.freeze(['id', 'kind', 'fullName', 'shortName']);

// descriptor 스냅샷: 던지는 getter를 실행하지 않고 거부한다.
function snapshot(obj) {
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return null;
  const out = {};
  for (const key of Object.keys(obj)) {
    const d = Object.getOwnPropertyDescriptor(obj, key);
    if (!d || !('value' in d)) return null; // 접근자 속성 거부
    out[key] = d.value;
  }
  return out;
}

export function displayWidth(text) {
  if (typeof text !== 'string') return -1;
  let w = 0;
  for (const ch of text) w += HANGUL_RE.test(ch) ? 2 : 1;
  return w;
}

function checkName(value, field, maxChars, errors) {
  if (typeof value !== 'string') { errors.push(`${field}:not-string`); return; }
  if (value !== value.trim() || value.includes('  ')) errors.push(`${field}:spacing`);
  if (!HANGUL_RE.test(value)) errors.push(`${field}:no-hangul`);
  if (LATIN_RE.test(value)) errors.push(`${field}:latin-subtitle`);
  if (!ALLOWED_NAME_RE.test(value)) errors.push(`${field}:bad-chars`);
  if ([...value].length > maxChars) errors.push(`${field}:too-long`);
  if ([...value].length === 0) errors.push(`${field}:empty`);
}

export function validateEntry(input) {
  const errors = [];
  const e = snapshot(input);
  if (!e) return { ok: false, errors: ['entry:not-plain-object'] };
  for (const k of Object.keys(e)) if (!ENTRY_KEYS.includes(k)) errors.push(`entry:unknown-key:${k}`);
  for (const k of ENTRY_KEYS) if (!(k in e)) errors.push(`entry:missing:${k}`);
  if (typeof e.id !== 'string' || !ID_RE.test(e.id)) errors.push('id:bad');
  const kindOk = typeof e.kind === 'string' && HUD_KINDS.includes(e.kind);
  if (!kindOk) errors.push('kind:unregistered');
  if (kindOk) {
    const spec = COMPACT_SPEC[e.kind];
    checkName(e.fullName, 'fullName', spec.maxFullChars, errors);
    checkName(e.shortName, 'shortName', spec.maxShortChars, errors);
    if (typeof e.shortName === 'string' && displayWidth(e.shortName) > spec.maxShortWidth) {
      errors.push('shortName:too-wide');
    }
    if (typeof e.fullName === 'string' && typeof e.shortName === 'string'
        && [...e.shortName].length > [...e.fullName].length) {
      errors.push('shortName:longer-than-full');
    }
  }
  return { ok: errors.length === 0, errors };
}

export function validateCatalog(input = HUD_ENTRIES) {
  const errors = [];
  if (!Array.isArray(input)) return { ok: false, errors: ['catalog:not-array'] };
  if (input.length === 0) errors.push('catalog:empty');
  // sparse 배열 거부
  for (let i = 0; i < input.length; i++) {
    if (!(i in input)) { errors.push(`catalog:sparse:${i}`); break; }
  }
  const ids = new Set(); const shorts = new Set();
  const counts = { boss: 0, elite: 0, drop: 0 };
  input.forEach((raw, i) => {
    const r = validateEntry(raw);
    r.errors.forEach((err) => errors.push(`[${i}]${err}`));
    const e = snapshot(raw);
    if (!e) return;
    if (typeof e.id === 'string') {
      if (ids.has(e.id)) errors.push(`catalog:duplicate-id:${e.id}`);
      ids.add(e.id);
    }
    if (typeof e.kind === 'string' && typeof e.shortName === 'string') {
      const key = `${e.kind}:${e.shortName}`;
      if (shorts.has(key)) errors.push(`catalog:duplicate-short:${key}`);
      shorts.add(key);
      if (e.kind in counts) counts[e.kind]++;
    }
  });
  for (const k of HUD_KINDS) if (counts[k] === 0) errors.push(`catalog:missing-kind:${k}`);
  return { ok: errors.length === 0, errors, counts };
}

export function getEntry(id) {
  if (typeof id !== 'string') return null;
  return HUD_ENTRIES.find((e) => e.id === id) || null;
}

export function listEntries(kind) {
  if (kind === undefined) return [...HUD_ENTRIES];
  if (!HUD_KINDS.includes(kind)) return null;
  return HUD_ENTRIES.filter((e) => e.kind === kind);
}

// 원본 표기에서 영어 부제를 제거한 한글 전용 컴팩트 라벨을 만든다.
// 예: '피의 군주 · Blood Lord' -> '피의 군주', '피의 군주 (Blood Lord)' -> '피의 군주'
// 제거 후 한글이 남지 않거나 규격 초과면 fail-closed로 null.
export function compactLabel(raw, kind) {
  if (typeof raw !== 'string' || !HUD_KINDS.includes(kind)) return null;
  if (/[\u0000-\u001f\u007f]/.test(raw)) return null;
  let s = raw.replace(/\([^)]*\)/g, ' '); // 괄호 부제 제거
  // 구분자 뒤 영어 부제 구간 제거: 한글 구간만 유지
  const parts = s.split(/[·|/\-–—:]/).map((p) => p.trim()).filter(Boolean);
  const hangulParts = parts.filter((p) => HANGUL_RE.test(p) && !LATIN_RE.test(p));
  if (hangulParts.length === 0) return null;
  s = hangulParts.join('·').replace(/\s+/g, ' ').trim();
  if (!ALLOWED_NAME_RE.test(s) || LATIN_RE.test(s)) return null;
  const spec = COMPACT_SPEC[kind];
  if ([...s].length > spec.maxFullChars) return null;
  return s;
}

// HUD 표시 계획: 좁은 화면(모바일)이면 단축명, 아니면 전체명.
// 위조 id/폭은 fail-closed.
export function planHudLabel(id, viewportWidthPx) {
  const e = getEntry(id);
  if (!e) return { ok: false, errors: ['id:unregistered'] };
  if (typeof viewportWidthPx !== 'number' || !Number.isFinite(viewportWidthPx)
      || viewportWidthPx <= 0 || viewportWidthPx > 10000) {
    return { ok: false, errors: ['viewport:bad'] };
  }
  const compact = viewportWidthPx <= MOBILE_COMPACT_MAX_PX;
  const label = compact ? e.shortName : e.fullName;
  return {
    ok: true, id: e.id, kind: e.kind, label, compact,
    width: displayWidth(label),
    spec: COMPACT_SPEC[e.kind],
  };
}
