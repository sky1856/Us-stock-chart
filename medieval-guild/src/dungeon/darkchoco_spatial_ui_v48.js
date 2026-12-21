// darkchoco_spatial_ui_v48.js — 《다크 솔트》 다크초코 3D 엔진 v4.8 「1드로우콜 GPU 데미지 아틀라스 · 3D 거리 마커 · 미니맵 레이더」 독립 모듈
// ════════════════════════════════════════════════════════════════════════════
// 박지훈 님 지시: 《템빨》 14장 스크린샷 기준 — "거리랑" · "아이콘 크기들" · "화면 가리는 건 다 줄여"
//
// 본편(dungeon3d.js · index.html)과 병렬 모듈(darkchoco_render_v48.js · darkchoco_combat_feel_v48.js) 무수정 ·
// THREE 를 인자로 주입받는(import 없음) 독립 모듈 · Three.js r147 호환 · 결정론(Math.random 없음) · 문서 생성은 주입.
//
//  ■ ① 1드로우콜 GPU 인스턴스 데미지·상태 플로팅 텍스트 아틀라스
//    · ATLAS: 8×8 셀(64칸) · 512px 한글/숫자/크리티컬 아이콘 텍스처 1장.
//      0-9 · ',' · '+' · '!' · 한글 음절(치명타·회복·막기·면역·출혈·화상·빙결·기절·회피 조합 17자) · 크리티컬 폭발 아이콘.
//    · createDamageTextSystem(THREE, opts) — InstancedBufferGeometry(12자 쿼드 = 48정점/72인덱스) +
//      InstancedBufferAttribute 8종(vec4×8/슬롯) + 커스텀 ShaderMaterial = Mesh 1개 = **1 드로우콜**.
//      슬롯은 256개 링버퍼(고정 Float32Array · spawn 시 제자리 기록 · 런타임 할당 0).
//      포물선 상승(dy = rise·(2t−t²)) · 횡 포물선 아크 · 탄성 크기 펀치(1 + punch·e^(−6t)·cos(4πt)) ·
//      페이드 인/아웃(smoothstep)을 전부 버텍스 셰이더가 uTime 만으로 계산 → 프레임당 GPU 업로드 0 B.
//      kind: normal · critical(아이콘 접두) · heal('+') · block('막기') · immune('면역') · bleed('출혈') ·
//      burn('화상') · freeze('빙결') · stun('기절') · dodge('회피'). 256개 동시 활성 · 초과 시 가장 오래된 슬롯 덮어쓰기(오버플로 0).
//    · 한글 전용 라벨(아틀라스 글리프에 라틴 문자 0자) · 숫자 0~99,999,999 · '46,366' 콤마 포맷.
//
//  ■ ② 3D 공간 거리 마커 & NPC/시설 투영 브리지
//    · FACILITY_CATALOG: 대장간 · 여신 성소 · 성문 · 포탈 · 보스 · 주민(NPC) — 한글 전용 라벨.
//    · createSpatialMarkerBridge(THREE, opts) — 월드 좌표(대장간·여신 성소·성문·포탈·보스)에서 플레이어까지
//      실제 유클리드 3D 거리(m) → "25m"(1km 이상 "1.2km"), 원근 카메라 투영 2D 화면 좌표, 안전 영역(safeArea)
//      밖이면 가장자리 클램프 + 화면 밖 방향 화살표 각도(뒤쪽 점은 view-space 방향, 0 이면 아래로).
//    · MARKER_SIZE_PRESETS: compact(아이콘 16px·라벨 11px·거리 10px — 화면 가림 최소 모바일 기본) ·
//      standard(20·13·11.5) · large(26·15·13). chooseMarkerPreset(viewport): 짧은 변 < 520 → compact.
//    · 화면 밖 마커는 라벨 숨김(아이콘+화살표만) · maxRangeMeters 밖은 숨김 · 우선순위 정렬 · touch 히트 테스트.
//
//  ■ ③ 고정밀 미니맵 레이더 투영기
//    · createMinimapRadar(opts) — player · ally · enemy · elite · boss · facility 를 고정 슬롯 버퍼(기본 128)에
//      복사하고 10Hz(100ms) 스로틀로만 재계산(한 프레임 다중 호출 시 재계산 0). 북쪽(−z)=위, camera yaw 회전 지원,
//      rangeMeters 밖은 원형 테두리에 핀 고정(clamped·dim) · 출력은 재사용 TypedArray(업데이트당 할당 0).
//    · drawRadar2D(ctx, radar, layout) — 종류별로 경로를 묶어 1회씩 fill(≤6 fill + 배경/테두리)하는 단일 레이어 페인터.
//
//  · 입력 검증: 생성 옵션은 fail-closed(알 수 없는 키·범위 밖 값 → 예외), 런타임 spawn/엔티티는 거부 카운트.
//  · 검증: medieval-guild/qa/test_darkchoco_spatial_ui_v48.js (Node · 실제 r147 three.min.js)
//          medieval-guild/qa/spatial_ui_v48_preview.html + qa/smoke_darkchoco_spatial_ui_v48.py
//            (Playwright WebGL2 1920×1080 + iPhone UA 390×844) → /workspace/downloads/darkchoco-v48-spatial-ui.png
// ════════════════════════════════════════════════════════════════════════════

export const MODULE_ID = 'darkchoco_spatial_ui_v48';
export const MODULE_VERSION = '48.0.0';

const TAU = Math.PI * 2;
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const isFiniteNum = (v) => typeof v === 'number' && Number.isFinite(v);
const isInt = (v) => typeof v === 'number' && Number.isInteger(v);
const isPlainObject = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const hasOwn = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
const round6 = (v) => Math.round(v * 1e6) / 1e6;
const smoothstep = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

function requireTHREE(THREE, ctors, label) {
  if (!THREE || (typeof THREE !== 'object' && typeof THREE !== 'function')) {
    throw new TypeError(label + ': THREE (Three.js r147) 를 주입해야 합니다');
  }
  for (const k of ctors || []) {
    if (THREE[k] === undefined) throw new TypeError(label + ': THREE.' + k + ' 가 필요합니다');
  }
  return THREE;
}
function checkKeys(input, allowed, label) {
  if (input === undefined || input === null) return {};
  if (!isPlainObject(input)) throw new TypeError(label + ': 옵션은 객체여야 합니다');
  for (const k of Object.keys(input)) {
    if (!hasOwn(allowed, k)) throw new TypeError(label + ': 알 수 없는 옵션 — ' + k);
  }
  return input;
}
function numOpt(o, key, spec, label) {
  if (!hasOwn(o, key) || o[key] === undefined) return spec.def;
  const v = o[key];
  if (!isInt(v) || v < spec.min || v > spec.max) {
    throw new RangeError(label + '.' + key + ': ' + spec.min + '..' + spec.max + ' 정수여야 합니다');
  }
  return v;
}
function enumOpt(o, key, list, def, label) {
  if (!hasOwn(o, key) || o[key] === undefined) return def;
  const v = o[key];
  if (typeof v !== 'string' || list.indexOf(v) < 0) throw new RangeError(label + '.' + key + ': 허용 값 ' + list.join('/'));
  return v;
}

/* ════════════════════════════════════════════════════════════════════════
   ① 텍스처 아틀라스 — 한글/숫자/크리티컬 아이콘 (8×8 셀 · 512px)
   ════════════════════════════════════════════════════════════════════════ */
export const ATLAS_COLS = 8;
export const ATLAS_ROWS = 8;
export const ATLAS_CELLS = ATLAS_COLS * ATLAS_ROWS; // 64
export const ATLAS_CELL_PX = 64;
export const ATLAS_SIZE_PX = ATLAS_COLS * ATLAS_CELL_PX; // 512
export const ATLAS_DRAW_MARGIN_PX = 6;  // 글자 드로잉 안전 여백(셀 안쪽)
export const ATLAS_UV_INSET_PX = 1.5;   // UV 샘플링 인셋(셀 경계 블리딩 차단)
export const GLYPH_ADV_DEN = 64;        // advance 양자화 분모(1/64 단위)
export const GLYPH_PACK_DIV = 65;       // ref = cell*65 + advanceQ (advanceQ 0..64)

// 셀 순서(행 우선, 0 = 좌상단). advance 는 셀 높이(1.0) 대비 가로 진행폭.
const GLYPH_DEFS = [
  // 숫자 10자 (slender advance)
  ['0', 'digit', 0.62], ['1', 'digit', 0.62], ['2', 'digit', 0.62], ['3', 'digit', 0.62], ['4', 'digit', 0.62],
  ['5', 'digit', 0.62], ['6', 'digit', 0.62], ['7', 'digit', 0.62], ['8', 'digit', 0.62], ['9', 'digit', 0.62],
  // 부호·문장부호
  [',', 'punct', 0.34], ['+', 'punct', 0.66], ['!', 'punct', 0.42],
  // 크리티컬 폭발 아이콘
  ['CRIT_ICON', 'icon', 0.92],
  // 한글 음절(치명타 · 회복 · 막기 · 면역 · 출혈 · 화상 · 빙결 · 기절 · 회피 조합)
  ['치', 'hangul', 1.0], ['명', 'hangul', 1.0], ['타', 'hangul', 1.0], ['회', 'hangul', 1.0], ['복', 'hangul', 1.0],
  ['막', 'hangul', 1.0], ['기', 'hangul', 1.0], ['면', 'hangul', 1.0], ['역', 'hangul', 1.0], ['출', 'hangul', 1.0],
  ['혈', 'hangul', 1.0], ['화', 'hangul', 1.0], ['상', 'hangul', 1.0], ['빙', 'hangul', 1.0], ['결', 'hangul', 1.0],
  ['절', 'hangul', 1.0], ['피', 'hangul', 1.0],
];

export const GLYPH_COUNT = GLYPH_DEFS.length; // 31
export const GLYPH_TABLE = Object.freeze(GLYPH_DEFS.map((d, cell) => {
  const advanceQ = Math.round(d[2] * GLYPH_ADV_DEN);
  return Object.freeze({
    cell, key: d[0], char: d[1] === 'icon' ? '✦' : d[0], type: d[1],
    advanceQ, advance: advanceQ / GLYPH_ADV_DEN,
    ref: cell * GLYPH_PACK_DIV + advanceQ,
  });
}));
const GLYPH_BY_KEY = new Map(GLYPH_TABLE.map((g) => [g.key, g]));

export function glyphByKey(key) {
  return typeof key === 'string' && GLYPH_BY_KEY.has(key) ? GLYPH_TABLE[GLYPH_BY_KEY.get(key).cell] : null;
}
export function packGlyphRef(cell, advance) {
  if (!isInt(cell) || cell < 0 || cell >= ATLAS_CELLS) throw new RangeError('packGlyphRef: cell 범위 0..' + (ATLAS_CELLS - 1));
  if (!isFiniteNum(advance) || advance < 0 || advance > 1) throw new RangeError('packGlyphRef: advance 0..1');
  return cell * GLYPH_PACK_DIV + Math.round(advance * GLYPH_ADV_DEN);
}
export function unpackGlyphRef(ref) {
  if (!isFiniteNum(ref) || ref < 0 || ref >= ATLAS_CELLS * GLYPH_PACK_DIV + GLYPH_ADV_DEN) {
    return { cell: -1, advanceQ: 0, advance: 0 };
  }
  const cell = Math.floor(ref / GLYPH_PACK_DIV + 1e-9);
  const advanceQ = ref - cell * GLYPH_PACK_DIV;
  return { cell, advanceQ, advance: advanceQ / GLYPH_ADV_DEN };
}
export function glyphRefOf(key) {
  const g = glyphByKey(key);
  return g ? g.ref : -1;
}
export function atlasCellPixelRect(cell) {
  if (!isInt(cell) || cell < 0 || cell >= ATLAS_CELLS) return null;
  const col = cell % ATLAS_COLS;
  const row = Math.floor(cell / ATLAS_COLS);
  return { x: col * ATLAS_CELL_PX, y: row * ATLAS_CELL_PX, w: ATLAS_CELL_PX, h: ATLAS_CELL_PX };
}
// 셀의 UV 사각형. flipY=true(THREE CanvasTexture 기본) → v=0 이 이미지 아래쪽.
export function atlasUVRect(cell, opts) {
  const o = opts === undefined ? {} : checkKeys(opts, { flipY: 1, insetPx: 1 }, 'atlasUVRect');
  const flipY = o.flipY === undefined ? true : !!o.flipY;
  const insetPx = o.insetPx === undefined ? ATLAS_UV_INSET_PX : o.insetPx;
  if (!isFiniteNum(insetPx) || insetPx < 0 || insetPx > ATLAS_CELL_PX / 4) throw new RangeError('atlasUVRect: insetPx 0..16');
  if (!isInt(cell) || cell < 0 || cell >= ATLAS_CELLS) throw new RangeError('atlasUVRect: cell 범위 0..' + (ATLAS_CELLS - 1));
  const col = cell % ATLAS_COLS;
  const row = Math.floor(cell / ATLAS_COLS);
  const cw = ATLAS_CELL_PX / ATLAS_SIZE_PX; // 1/8
  const ins = insetPx / ATLAS_SIZE_PX;
  const u0 = col * cw + ins;
  const u1 = (col + 1) * cw - ins;
  let v0; let v1;
  if (flipY) {
    v1 = 1 - row * cw - ins;        // 위(큰 v)
    v0 = 1 - (row + 1) * cw + ins;  // 아래(작은 v)
  } else {
    v0 = row * cw + ins;
    v1 = (row + 1) * cw - ins;
  }
  return { u0: round6(u0), v0: round6(v0), u1: round6(u1), v1: round6(v1) };
}

export function validateGlyphCatalog() {
  const errors = [];
  if (ATLAS_COLS * ATLAS_ROWS !== ATLAS_CELLS) errors.push('atlas:grid');
  if (GLYPH_COUNT > ATLAS_CELLS) errors.push('atlas:overflow');
  const seen = new Set();
  for (const g of GLYPH_TABLE) {
    if (seen.has(g.key)) errors.push('glyph:dup:' + g.key);
    seen.add(g.key);
    if (g.advanceQ < 1 || g.advanceQ > GLYPH_ADV_DEN) errors.push('glyph:advance:' + g.key);
    if (g.type === 'hangul' && !/^[가-힣]$/.test(g.char)) errors.push('glyph:hangul:' + g.key);
    if (g.type === 'digit' && !/^[0-9]$/.test(g.char)) errors.push('glyph:digit:' + g.key);
    if (!/^[0-9A-Za-z가-힣,+!_]+$/.test(g.key)) errors.push('glyph:key:' + g.key);
    // 라틴 알파벳 글리프 금지(한글 전용 라벨 · 숫자 · 기호 · 아이콘만)
    if (/^[A-Za-z]$/.test(g.key)) errors.push('glyph:latin:' + g.key);
  }
  return { ok: errors.length === 0, errors };
}

// 512×512 캔버스에 아틀라스를 그린다. ctx 는 2D 컨텍스트(브라우저 CanvasRenderingContext2D 또는 테스트 목).
export function drawGlyphAtlas(ctx, opts) {
  const o = opts === undefined ? {} : checkKeys(opts, { fontFamily: 1, sizePx: 1 }, 'drawGlyphAtlas');
  if (!ctx || typeof ctx.clearRect !== 'function') throw new TypeError('drawGlyphAtlas: 2D 컨텍스트가 필요합니다');
  const sizePx = o.sizePx === undefined ? ATLAS_SIZE_PX : o.sizePx;
  if (sizePx !== ATLAS_SIZE_PX) throw new RangeError('drawGlyphAtlas: sizePx 는 ' + ATLAS_SIZE_PX + ' 고정');
  const fontFamily = o.fontFamily || '"Noto Sans CJK KR", "NanumGothic", "Apple SD Gothic Neo", "Malgun Gothic", sans-serif';
  ctx.clearRect(0, 0, ATLAS_SIZE_PX, ATLAS_SIZE_PX);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  for (const g of GLYPH_TABLE) {
    const r = atlasCellPixelRect(g.cell);
    const cx = r.x + r.w / 2;
    const cy = r.y + r.h / 2;
    const inner = r.w - ATLAS_DRAW_MARGIN_PX * 2;
    if (g.type === 'icon') {
      // 크리티컬 폭발 아이콘 — 8갈래 별 + 중심 원(흰 채움 · 검은 외곽)
      const spikes = 8;
      const outer = inner * 0.5;
      const innerR = inner * 0.2;
      const path = () => {
        ctx.beginPath();
        for (let i = 0; i < spikes * 2; i++) {
          const ang = -Math.PI / 2 + (i * Math.PI) / spikes;
          const rad = i % 2 === 0 ? outer : innerR;
          const px = cx + Math.cos(ang) * rad;
          const py = cy + Math.sin(ang) * rad;
          if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
        }
        ctx.closePath();
      };
      path();
      ctx.fillStyle = 'rgba(0,0,0,0.9)';
      ctx.strokeStyle = 'rgba(0,0,0,0.9)';
      ctx.lineWidth = 7;
      ctx.stroke();
      path();
      ctx.fillStyle = '#ffffff';
      ctx.fill();
      continue;
    }
    const isHangul = g.type === 'hangul';
    const isPunct = g.type === 'punct';
    const fontPx = isHangul ? 50 : isPunct ? (g.key === ',' ? 58 : 48) : 52;
    ctx.font = '900 ' + fontPx + 'px ' + fontFamily;
    // 외곽선(검정) → 흰 채움. 셰이더가 흰색을 종류 색으로 곱해 틴트한다.
    ctx.lineWidth = isHangul ? 7 : 6;
    ctx.strokeStyle = 'rgba(8,10,16,0.92)';
    ctx.strokeText(g.char, cx, cy + (isHangul ? 2 : 0));
    ctx.fillStyle = '#ffffff';
    ctx.fillText(g.char, cx, cy + (isHangul ? 2 : 0));
  }
  return { cells: GLYPH_COUNT, sizePx: ATLAS_SIZE_PX };
}

/* ════════════════════════════════════════════════════════════════════════
   ①-b 데미지·상태 플로팅 텍스트 프리셋과 모션 평가기(셰이더와 같은 식)
   ════════════════════════════════════════════════════════════════════════ */
export const MAX_DAMAGE_SLOTS = 256;
export const MAX_GLYPHS_PER_TEXT = 12;
export const MAX_DAMAGE_VALUE = 99999999;

// 모션 상수 — 버텍스 셰이더와 evaluateDamageTextMotion 이 같은 값을 쓴다.
export const DAMAGE_MOTION = Object.freeze({
  punchDecay: 6.0,
  punchOmega: 12.566370614, // cos(2π·2t)
  fadeInEnd: 0.06,
  fadeOutStart: 0.55,
  arcPeak: 4.0,
});

export const DAMAGE_TEXT_KINDS = Object.freeze([
  'normal', 'critical', 'heal', 'block', 'immune', 'bleed', 'burn', 'freeze', 'stun', 'dodge',
]);

export const DAMAGE_TEXT_PRESETS = Object.freeze({
  normal: Object.freeze({ numeric: true, prefix: Object.freeze([]), label: null, color: '#f4f1e6', scale: 1.0, life: 0.85, rise: 1.25, arc: 0.35, punch: 0.22, opacity: 1 }),
  critical: Object.freeze({ numeric: true, prefix: Object.freeze(['CRIT_ICON']), label: null, color: '#ffd24a', scale: 1.6, life: 1.2, rise: 1.9, arc: 0.65, punch: 0.42, opacity: 1 }),
  heal: Object.freeze({ numeric: true, prefix: Object.freeze(['+']), label: null, color: '#74e58f', scale: 1.05, life: 0.95, rise: 1.3, arc: 0.3, punch: 0.18, opacity: 1 }),
  block: Object.freeze({ numeric: false, prefix: Object.freeze([]), label: '막기', color: '#a9c8ea', scale: 1.0, life: 0.8, rise: 1.0, arc: 0.2, punch: 0.14, opacity: 1 }),
  immune: Object.freeze({ numeric: false, prefix: Object.freeze([]), label: '면역', color: '#dcdcec', scale: 1.0, life: 0.8, rise: 1.0, arc: 0.2, punch: 0.14, opacity: 1 }),
  bleed: Object.freeze({ numeric: false, prefix: Object.freeze([]), label: '출혈', color: '#ef4436', scale: 0.95, life: 0.9, rise: 1.1, arc: 0.22, punch: 0.16, opacity: 1 }),
  burn: Object.freeze({ numeric: false, prefix: Object.freeze([]), label: '화상', color: '#ff8c2e', scale: 0.95, life: 0.9, rise: 1.1, arc: 0.22, punch: 0.16, opacity: 1 }),
  freeze: Object.freeze({ numeric: false, prefix: Object.freeze([]), label: '빙결', color: '#7edbff', scale: 0.95, life: 0.9, rise: 1.1, arc: 0.22, punch: 0.16, opacity: 1 }),
  stun: Object.freeze({ numeric: false, prefix: Object.freeze([]), label: '기절', color: '#ffe36b', scale: 0.95, life: 0.9, rise: 1.1, arc: 0.22, punch: 0.16, opacity: 1 }),
  dodge: Object.freeze({ numeric: false, prefix: Object.freeze([]), label: '회피', color: '#cfd6e2', scale: 0.95, life: 0.8, rise: 1.0, arc: 0.2, punch: 0.14, opacity: 1 }),
});
export const DAMAGE_TEXT_KIND_LIST = DAMAGE_TEXT_KINDS;
const KIND_INDEX = new Map(DAMAGE_TEXT_KINDS.map((k, i) => [k, i]));
const KIND_META = DAMAGE_TEXT_KINDS.map((k) => resolveKindMeta(k));

const HEX_RE = /^#[0-9a-f]{6}$/;
const HANGUL_LABEL_RE = /^[가-힣]+(?: [가-힣]+)*$/;

function hexToRgb(hex) {
  return [parseInt(hex.slice(1, 3), 16) / 255, parseInt(hex.slice(3, 5), 16) / 255, parseInt(hex.slice(5, 7), 16) / 255];
}
function resolveKindMeta(kind) {
  const p = DAMAGE_TEXT_PRESETS[kind];
  const refs = [];
  for (const key of p.prefix) {
    const r = glyphRefOf(key);
    if (r < 0) throw new Error('preset prefix glyph missing: ' + kind + '/' + key);
    refs.push(r);
  }
  if (!p.numeric && p.label) {
    for (const ch of p.label) {
      const r = glyphRefOf(ch);
      if (r < 0) throw new Error('preset label glyph missing: ' + kind + '/' + ch);
      refs.push(r);
    }
  }
  return { prefixRefs: refs, rgb: hexToRgb(p.color) };
}

export function validateDamageTextCatalog() {
  const errors = [];
  if (DAMAGE_TEXT_KINDS.length !== Object.keys(DAMAGE_TEXT_PRESETS).length) errors.push('kinds:count');
  if (glyphRefOf(',') < 0) errors.push('glyph:comma');
  for (let d = 0; d <= 9; d++) if (glyphRefOf(String(d)) < 0) errors.push('glyph:digit:' + d);
  for (const k of DAMAGE_TEXT_KINDS) {
    const p = DAMAGE_TEXT_PRESETS[k];
    if (!p) { errors.push('preset:missing:' + k); continue; }
    if (!HEX_RE.test(p.color)) errors.push('preset:color:' + k);
    if (!(p.life > 0 && p.life <= 3)) errors.push('preset:life:' + k);
    if (!(p.scale > 0 && p.scale <= 4)) errors.push('preset:scale:' + k);
    if (!(p.rise >= 0 && p.rise <= 6)) errors.push('preset:rise:' + k);
    if (!(p.arc >= 0 && p.arc <= 4)) errors.push('preset:arc:' + k);
    if (!(p.punch >= 0 && p.punch <= 1)) errors.push('preset:punch:' + k);
    if (!p.numeric) {
      if (typeof p.label !== 'string' || !HANGUL_LABEL_RE.test(p.label)) errors.push('preset:label-not-hangul:' + k);
      if (p.label.length + p.prefix.length > MAX_GLYPHS_PER_TEXT) errors.push('preset:label-too-long:' + k);
    }
    try { resolveKindMeta(k); } catch (e) { errors.push('preset:glyph:' + k); }
  }
  return { ok: errors.length === 0, errors };
}

// 정수 0..99,999,999 → '46,366' (콤마 포맷).
export function formatDamageNumber(value) {
  if (!isInt(value) || value < 0 || value > MAX_DAMAGE_VALUE) {
    throw new RangeError('formatDamageNumber: 0..' + MAX_DAMAGE_VALUE + ' 정수여야 합니다');
  }
  let s = String(value);
  if (s.length <= 3) return s;
  let out = '';
  const lead = s.length % 3 || 3;
  out += s.slice(0, lead);
  for (let i = lead; i < s.length; i += 3) out += ',' + s.slice(i, i + 3);
  return out;
}

// 종류별 글리프 시퀀스(ref 배열). numeric 종류는 value 필수(0..MAX 정수), 글자 종류는 value 무시.
export function composeGlyphSequence(kind, value) {
  if (typeof kind !== 'string' || !KIND_INDEX.has(kind)) throw new TypeError('composeGlyphSequence: 알 수 없는 kind — ' + kind);
  const p = DAMAGE_TEXT_PRESETS[kind];
  const meta = KIND_META[KIND_INDEX.get(kind)];
  const refs = meta.prefixRefs.slice();
  if (p.numeric) {
    if (!isInt(value) || value < 0 || value > MAX_DAMAGE_VALUE) {
      throw new RangeError('composeGlyphSequence: ' + kind + ' value 0..' + MAX_DAMAGE_VALUE + ' 정수여야 합니다');
    }
    writeNumberRefs(value, refs);
  }
  if (refs.length > MAX_GLYPHS_PER_TEXT) throw new RangeError('composeGlyphSequence: 글리프 상한 초과');
  return { kind, count: refs.length, refs, text: p.numeric ? ((p.prefix.includes('CRIT_ICON') ? '✦' : p.prefix.join('')) + formatDamageNumber(Math.min(value, MAX_DAMAGE_VALUE))) : p.label };
}

const SCRATCH_DIGITS = new Int8Array(8);
function writeNumberRefs(value, out) {
  let n = 0;
  let tmp = value;
  do { SCRATCH_DIGITS[n++] = tmp % 10; tmp = Math.floor(tmp / 10); } while (tmp > 0);
  for (let i = n - 1; i >= 0; i--) {
    out.push(GLYPH_TABLE[SCRATCH_DIGITS[i]].ref);
    if (i > 0 && i % 3 === 0) out.push(GLYPH_TABLE[10].ref); // ','
  }
  return out.length;
}

// 버텍스 셰이더와 같은 모션 곡선을 JS 로 평가한다(계약 검증용 · 실렌더는 GPU).
// motion = { baseSize, rise, arc, punch, opacity, seed }, t = 경과/수명 (0..1+).
export function evaluateDamageTextMotion(motion, t) {
  if (!isPlainObject(motion)) throw new TypeError('evaluateDamageTextMotion: motion 객체가 필요합니다');
  const baseSize = motion.baseSize;
  const rise = motion.rise;
  const arc = motion.arc;
  const punch = motion.punch;
  const opacity = motion.opacity === undefined ? 1 : motion.opacity;
  const seed = motion.seed === undefined ? 0 : motion.seed;
  if (![baseSize, rise, arc, punch, opacity, seed, t].every(isFiniteNum)) return null;
  if (t >= 1) return { t: 1, dead: true, dy: rise, dx: 0, size: baseSize, punchMul: 1, alpha: 0 };
  const tt = clamp(t, 0, 1);
  const dy = rise * (2 * tt - tt * tt);
  const dx = arc * seed * (DAMAGE_MOTION.arcPeak * tt * (1 - tt));
  const punchMul = 1 + punch * Math.exp(-DAMAGE_MOTION.punchDecay * tt) * Math.cos(DAMAGE_MOTION.punchOmega * tt);
  const alpha = opacity * smoothstep(0, DAMAGE_MOTION.fadeInEnd, tt) * (1 - smoothstep(DAMAGE_MOTION.fadeOutStart, 1, tt));
  return { t: tt, dead: false, dy, dx, size: baseSize * punchMul, punchMul, alpha };
}

/* ════════════════════════════════════════════════════════════════════════
   ①-c 1드로우콜 GPU 인스턴스 시스템
   ════════════════════════════════════════════════════════════════════════ */
export const DAMAGE_TEXT_VERTEX_SHADER = `
uniform float uTime;
uniform vec2 uAtlasGrid;
uniform vec2 uAtlasInsetUV;

attribute vec4 iGlyphA;
attribute vec4 iGlyphB;
attribute vec4 iGlyphC;
attribute vec4 iAnchor;
attribute vec4 iTiming;
attribute vec4 iMotion;
attribute vec4 iColor;
attribute vec4 iMeta;

varying vec2 vUv;
varying vec4 vColor;

const float PACK_DIV = 65.0;
const float ADV_DEN = 64.0;
const float PUNCH_DECAY = 6.0;
const float PUNCH_OMEGA = 12.566370614;
const float ARC_PEAK = 4.0;

float glyphRefAt(float k) {
  if (k < 0.5) return iGlyphA.x;
  if (k < 1.5) return iGlyphA.y;
  if (k < 2.5) return iGlyphA.z;
  if (k < 3.5) return iGlyphA.w;
  if (k < 4.5) return iGlyphB.x;
  if (k < 5.5) return iGlyphB.y;
  if (k < 6.5) return iGlyphB.z;
  if (k < 7.5) return iGlyphB.w;
  if (k < 8.5) return iGlyphC.x;
  if (k < 9.5) return iGlyphC.y;
  if (k < 10.5) return iGlyphC.z;
  return iGlyphC.w;
}
float cellOf(float ref) { return floor(ref / PACK_DIV + 0.0001); }
float advOf(float ref) { float c = cellOf(ref); return (ref - c * PACK_DIV) / ADV_DEN; }

void main() {
  float slot = position.z;
  float count = iMeta.x;
  float elapsed = uTime - iTiming.x;
  if (slot >= count - 0.5 || elapsed < 0.0 || elapsed >= iTiming.y) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    vUv = vec2(0.0);
    vColor = vec4(0.0);
    return;
  }
  float t = clamp(elapsed / iTiming.y, 0.0, 1.0);
  // parabolic rise, lateral parabola arc, elastic size punch, fade in/out -- all from uTime only
  float rise = iMotion.x * (2.0 * t - t * t);
  float arc = iMotion.y * iAnchor.w * ARC_PEAK * t * (1.0 - t);
  float punch = 1.0 + iMotion.z * exp(-PUNCH_DECAY * t) * cos(PUNCH_OMEGA * t);
  float fadeIn = smoothstep(0.0, 0.06, t);
  float fadeOut = 1.0 - smoothstep(0.55, 1.0, t);
  float size = iMotion.w * punch;

  float ref = glyphRefAt(slot);
  float adv = advOf(ref);
  float before = 0.0;
  float total = 0.0;
  for (int k = 0; k < 12; k++) {
    float fk = float(k);
    if (fk < count - 0.5) {
      float a = advOf(glyphRefAt(fk));
      total += a;
      if (fk < slot - 0.5) before += a;
    }
  }
  float lx = (before - total * 0.5 + position.x * adv) * size;
  float ly = (position.y - 0.5) * size;

  // view-space billboard: always faces the camera
  vec4 mv = viewMatrix * vec4(iAnchor.xyz, 1.0);
  mv.xy += vec2(arc + lx, rise + ly);
  gl_Position = projectionMatrix * mv;

  float cell = cellOf(ref);
  float col = mod(cell, uAtlasGrid.x);
  float row = floor(cell / uAtlasGrid.x);
  float cellU0 = col / uAtlasGrid.x + uAtlasInsetUV.x;
  float cellU1 = (col + 1.0) / uAtlasGrid.x - uAtlasInsetUV.x;
  float cellV1 = 1.0 - row / uAtlasGrid.y - uAtlasInsetUV.y;
  float cellV0 = 1.0 - (row + 1.0) / uAtlasGrid.y + uAtlasInsetUV.y;
  vUv = vec2(mix(cellU0, cellU1, position.x), mix(cellV0, cellV1, position.y));
  vColor = vec4(iColor.rgb, iColor.a * fadeIn * fadeOut);
}
`;

export const DAMAGE_TEXT_FRAGMENT_SHADER = `
uniform sampler2D uAtlas;
varying vec2 vUv;
varying vec4 vColor;

void main() {
  vec4 tex = texture2D(uAtlas, vUv);
  float a = tex.a * vColor.a;
  if (a < 0.01) discard;
  gl_FragColor = vec4(tex.rgb * vColor.rgb, a);
}
`;

export const DAMAGE_TEXT_OPTION_KEYS = Object.freeze({
  capacity: 1, atlasCanvas: 1, atlasTexture: 1, lineHeight: 1, fontFamily: 1,
  depthTest: 1, renderOrder: 1, blending: 1, time: 1, ownedTexture: 1,
});
export const DAMAGE_TEXT_RANGES = Object.freeze({
  capacity: Object.freeze({ min: 4, max: MAX_DAMAGE_SLOTS, def: MAX_DAMAGE_SLOTS }),
  lineHeight: Object.freeze({ min: 0.08, max: 3, def: 0.46 }),
  renderOrder: Object.freeze({ min: 0, max: 100000, def: 9990 }),
  time: Object.freeze({ min: -1e6, max: 1e9, def: 0 }),
});

export function normalizeDamageTextOptions(opts) {
  const o = checkKeys(opts, DAMAGE_TEXT_OPTION_KEYS, 'createDamageTextSystem');
  const capacity = numOpt(o, 'capacity', DAMAGE_TEXT_RANGES.capacity, 'createDamageTextSystem');
  let lineHeight = DAMAGE_TEXT_RANGES.lineHeight.def;
  if (hasOwn(o, 'lineHeight') && o.lineHeight !== undefined) {
    if (!isFiniteNum(o.lineHeight) || o.lineHeight < DAMAGE_TEXT_RANGES.lineHeight.min || o.lineHeight > DAMAGE_TEXT_RANGES.lineHeight.max) {
      throw new RangeError('createDamageTextSystem.lineHeight: ' + DAMAGE_TEXT_RANGES.lineHeight.min + '..' + DAMAGE_TEXT_RANGES.lineHeight.max);
    }
    lineHeight = o.lineHeight;
  }
  const renderOrder = numOpt(o, 'renderOrder', DAMAGE_TEXT_RANGES.renderOrder, 'createDamageTextSystem');
  const depthTest = hasOwn(o, 'depthTest') && o.depthTest !== undefined ? !!o.depthTest : false;
  const blending = enumOpt(o, 'blending', ['normal', 'additive'], 'normal', 'createDamageTextSystem');
  let time = 0;
  if (hasOwn(o, 'time') && o.time !== undefined) {
    if (!isFiniteNum(o.time) || o.time < DAMAGE_TEXT_RANGES.time.min || o.time > DAMAGE_TEXT_RANGES.time.max) throw new RangeError('createDamageTextSystem.time');
    time = o.time;
  }
  return {
    capacity, lineHeight, renderOrder, depthTest, blending, time,
    atlasCanvas: o.atlasCanvas || null,
    atlasTexture: o.atlasTexture || null,
    fontFamily: typeof o.fontFamily === 'string' ? o.fontFamily : undefined,
    ownedTexture: o.ownedTexture === undefined ? true : !!o.ownedTexture,
  };
}

function isValidPosition(p) {
  return isPlainObject(p) && isFiniteNum(p.x) && isFiniteNum(p.y) && isFiniteNum(p.z)
    && Math.abs(p.x) <= 1e6 && Math.abs(p.y) <= 1e6 && Math.abs(p.z) <= 1e6;
}

export function createDamageTextSystem(THREE, opts) {
  requireTHREE(THREE, ['InstancedBufferGeometry', 'InstancedBufferAttribute', 'BufferAttribute', 'ShaderMaterial', 'Mesh', 'Vector2', 'Vector4', 'CanvasTexture', 'NormalBlending', 'AdditiveBlending', 'FrontSide', 'ClampToEdgeWrapping', 'LinearFilter', 'DynamicDrawUsage'], 'createDamageTextSystem');
  const cfg = normalizeDamageTextOptions(opts);
  const capacity = cfg.capacity;
  const label = 'createDamageTextSystem';

  /* ── 아틀라스 텍스처 ── */
  let texture = null;
  let ownsTexture = false;
  let atlasCanvas = null;
  if (cfg.atlasTexture) {
    if (typeof cfg.atlasTexture.isTexture !== 'boolean') throw new TypeError(label + ': atlasTexture 는 THREE.Texture 여야 합니다');
    texture = cfg.atlasTexture;
    ownsTexture = false;
  } else {
    atlasCanvas = cfg.atlasCanvas;
    if (!atlasCanvas) {
      if (typeof document !== 'undefined' && typeof document.createElement === 'function') {
        atlasCanvas = document.createElement('canvas');
        atlasCanvas.width = ATLAS_SIZE_PX;
        atlasCanvas.height = ATLAS_SIZE_PX;
      } else {
        throw new TypeError(label + ': atlasCanvas 또는 atlasTexture 가 필요합니다(문서 없는 환경)');
      }
    }
    const ctx = typeof atlasCanvas.getContext === 'function' ? atlasCanvas.getContext('2d') : null;
    if (!ctx) throw new TypeError(label + ': atlasCanvas 2D 컨텍스트를 얻을 수 없습니다');
    if (atlasCanvas.width !== ATLAS_SIZE_PX) atlasCanvas.width = ATLAS_SIZE_PX;
    if (atlasCanvas.height !== ATLAS_SIZE_PX) atlasCanvas.height = ATLAS_SIZE_PX;
    drawGlyphAtlas(ctx, { fontFamily: cfg.fontFamily });
    texture = new THREE.CanvasTexture(atlasCanvas);
    texture.wrapS = THREE.ClampToEdgeWrapping;
    texture.wrapT = THREE.ClampToEdgeWrapping;
    texture.minFilter = THREE.LinearFilter; // 밉맵 없음 → 셀 블리딩 방지
    texture.magFilter = THREE.LinearFilter;
    texture.generateMipmaps = false;
    texture.flipY = true;
    texture.needsUpdate = true;
    ownsTexture = cfg.ownedTexture;
  }

  /* ── 기본 지오메트리: 12자 쿼드(48정점 · 72인덱스) ── */
  const geometry = new THREE.InstancedBufferGeometry();
  const vertCount = MAX_GLYPHS_PER_TEXT * 4;
  const posArr = new Float32Array(vertCount * 3);
  const CORNER_X = [0, 1, 0, 1];
  const CORNER_Y = [0, 0, 1, 1];
  for (let s = 0; s < MAX_GLYPHS_PER_TEXT; s++) {
    for (let c = 0; c < 4; c++) {
      const i = (s * 4 + c) * 3;
      posArr[i] = CORNER_X[c];
      posArr[i + 1] = CORNER_Y[c];
      posArr[i + 2] = s; // z = 글리프 슬롯(0..11)
    }
  }
  const indexArr = new Uint16Array(MAX_GLYPHS_PER_TEXT * 6);
  for (let s = 0; s < MAX_GLYPHS_PER_TEXT; s++) {
    const base = s * 4;
    indexArr[s * 6] = base; indexArr[s * 6 + 1] = base + 1; indexArr[s * 6 + 2] = base + 2;
    indexArr[s * 6 + 3] = base + 2; indexArr[s * 6 + 4] = base + 1; indexArr[s * 6 + 5] = base + 3;
  }
  const posAttr = new THREE.BufferAttribute(posArr, 3);
  geometry.setAttribute('position', posAttr);
  geometry.setIndex(new THREE.BufferAttribute(indexArr, 1));
  geometry.instanceCount = capacity;

  /* ── 인스턴스 속성 8종 (vec4 × 8 / 슬롯) ── */
  function instAttr() {
    const a = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 4), 4);
    a.setUsage(THREE.DynamicDrawUsage);
    return a;
  }
  const iGlyphA = instAttr(); const iGlyphB = instAttr(); const iGlyphC = instAttr();
  const iAnchor = instAttr(); const iTiming = instAttr(); const iMotion = instAttr();
  const iColor = instAttr(); const iMeta = instAttr();
  geometry.setAttribute('iGlyphA', iGlyphA);
  geometry.setAttribute('iGlyphB', iGlyphB);
  geometry.setAttribute('iGlyphC', iGlyphC);
  geometry.setAttribute('iAnchor', iAnchor);
  geometry.setAttribute('iTiming', iTiming);
  geometry.setAttribute('iMotion', iMotion);
  geometry.setAttribute('iColor', iColor);
  geometry.setAttribute('iMeta', iMeta);
  const attrList = [iGlyphA, iGlyphB, iGlyphC, iAnchor, iTiming, iMotion, iColor, iMeta];

  const uniforms = {
    uTime: { value: cfg.time },
    uAtlas: { value: texture },
    uAtlasGrid: { value: new THREE.Vector2(ATLAS_COLS, ATLAS_ROWS) },
    uAtlasInsetUV: { value: new THREE.Vector2(ATLAS_UV_INSET_PX / ATLAS_SIZE_PX, ATLAS_UV_INSET_PX / ATLAS_SIZE_PX) },
  };
  const material = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: DAMAGE_TEXT_VERTEX_SHADER,
    fragmentShader: DAMAGE_TEXT_FRAGMENT_SHADER,
    transparent: true,
    depthTest: cfg.depthTest,
    depthWrite: false,
    blending: cfg.blending === 'additive' ? THREE.AdditiveBlending : THREE.NormalBlending,
    side: THREE.FrontSide, // 단면(CCW) → r147 의 DoubleSide 투명 2패스 렌더를 피해 정확히 1드로우콜
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = 'darkchoco_damage_text_v48';
  mesh.frustumCulled = false;
  mesh.renderOrder = cfg.renderOrder;
  mesh.matrixAutoUpdate = false;
  mesh.updateMatrix();

  /* ── CPU 슬롯 상태: 링버퍼(제자리 기록 · 런타임 할당 0) ── */
  const aliveUntil = new Float64Array(capacity);
  const aliveFrom = new Float64Array(capacity);
  for (let i = 0; i < capacity; i++) { aliveUntil[i] = -Infinity; aliveFrom[i] = Infinity; }
  const scratchRefs = new Int32Array(MAX_GLYPHS_PER_TEXT);

  const st = {
    spawns: 0, rejected: 0, overwrites: 0, uploads: 0, cleared: 0,
    cursor: 0, serial: 0, maxActive: 0, disposeCalls: 0, disposed: false,
  };
  let lastTime = cfg.time;
  let disposedReport = null;

  function activeCount(now) {
    const t = now === undefined ? lastTime : now;
    let n = 0;
    for (let i = 0; i < capacity; i++) if (aliveUntil[i] > t && aliveFrom[i] <= t) n += 1;
    return n;
  }

  function markUpload() {
    for (let k = 0; k < attrList.length; k++) attrList[k].needsUpdate = true;
    st.uploads += 1;
  }

  function writeRef(slot, idx, ref) {
    const o = slot * 4;
    if (idx < 4) iGlyphA.array[o + idx] = ref;
    else if (idx < 8) iGlyphB.array[o + (idx - 4)] = ref;
    else iGlyphC.array[o + (idx - 8)] = ref;
  }

  // spawn({ kind, value, position:{x,y,z}, at?, seed? }) → 슬롯 번호(0..capacity-1) 또는 -1(거부)
  function spawn(input) {
    if (st.disposed) return -1;
    if (!isPlainObject(input)) { st.rejected += 1; return -1; }
    const kind = input.kind;
    if (typeof kind !== 'string' || !KIND_INDEX.has(kind)) { st.rejected += 1; return -1; }
    const position = input.position;
    if (!isValidPosition(position)) { st.rejected += 1; return -1; }
    const now = input.at === undefined ? lastTime : input.at;
    if (!isFiniteNum(now)) { st.rejected += 1; return -1; }
    const seedIn = input.seed;
    if (seedIn !== undefined && !isFiniteNum(seedIn)) { st.rejected += 1; return -1; }
    const kIdx = KIND_INDEX.get(kind);
    const preset = DAMAGE_TEXT_PRESETS[kind];
    const meta = KIND_META[kIdx];

    let count = 0;
    for (let i = 0; i < meta.prefixRefs.length; i++) scratchRefs[count++] = meta.prefixRefs[i];
    if (preset.numeric) {
      let v = input.value;
      if (!isFiniteNum(v) || v < 0) { st.rejected += 1; return -1; }
      v = Math.round(v);
      if (v > MAX_DAMAGE_VALUE) v = MAX_DAMAGE_VALUE;
      let n = 0;
      let tmp = v;
      do { SCRATCH_DIGITS[n++] = tmp % 10; tmp = Math.floor(tmp / 10); } while (tmp > 0);
      for (let i = n - 1; i >= 0; i--) {
        if (count >= MAX_GLYPHS_PER_TEXT) break;
        scratchRefs[count++] = GLYPH_TABLE[SCRATCH_DIGITS[i]].ref;
        if (i > 0 && i % 3 === 0 && count < MAX_GLYPHS_PER_TEXT) scratchRefs[count++] = GLYPH_TABLE[10].ref;
      }
    }
    if (count < 1) { st.rejected += 1; return -1; }

    const slot = st.cursor;
    st.cursor = (st.cursor + 1) % capacity;
    st.serial += 1;
    if (aliveUntil[slot] > now) st.overwrites += 1;
    aliveFrom[slot] = now;
    aliveUntil[slot] = now + preset.life;

    const o = slot * 4;
    // 글리프 12칸 초기화 후 기록
    iGlyphA.array[o] = 0; iGlyphA.array[o + 1] = 0; iGlyphA.array[o + 2] = 0; iGlyphA.array[o + 3] = 0;
    iGlyphB.array[o] = 0; iGlyphB.array[o + 1] = 0; iGlyphB.array[o + 2] = 0; iGlyphB.array[o + 3] = 0;
    iGlyphC.array[o] = 0; iGlyphC.array[o + 1] = 0; iGlyphC.array[o + 2] = 0; iGlyphC.array[o + 3] = 0;
    for (let k = 0; k < count; k++) writeRef(slot, k, scratchRefs[k]);

    // 결정론 시드 [-1,1]: 명시 시드는 클램프, 미지정 시 직렬번호 해시
    const seed = seedIn === undefined ? (((st.serial * 2654435761) >>> 0) % 201 - 100) / 100 : clamp(seedIn, -1, 1);

    iAnchor.array[o] = position.x; iAnchor.array[o + 1] = position.y; iAnchor.array[o + 2] = position.z; iAnchor.array[o + 3] = seed;
    iTiming.array[o] = now; iTiming.array[o + 1] = preset.life; iTiming.array[o + 2] = kIdx; iTiming.array[o + 3] = 0;
    iMotion.array[o] = preset.rise; iMotion.array[o + 1] = preset.arc; iMotion.array[o + 2] = preset.punch; iMotion.array[o + 3] = cfg.lineHeight * preset.scale;
    iColor.array[o] = meta.rgb[0]; iColor.array[o + 1] = meta.rgb[1]; iColor.array[o + 2] = meta.rgb[2]; iColor.array[o + 3] = preset.opacity;
    iMeta.array[o] = count; iMeta.array[o + 1] = 0; iMeta.array[o + 2] = 0; iMeta.array[o + 3] = 0;

    st.spawns += 1;
    const active = activeCount(now);
    if (active > st.maxActive) st.maxActive = active;
    markUpload();
    return slot;
  }

  // 프레임마다 uTime 만 갱신(속성 업로드 0 B · 할당 0).
  function step(nowSeconds) {
    if (st.disposed || !isFiniteNum(nowSeconds)) return activeCount();
    lastTime = nowSeconds;
    uniforms.uTime.value = nowSeconds;
    return activeCount(nowSeconds);
  }
  function setTime(nowSeconds) {
    if (!isFiniteNum(nowSeconds) || st.disposed) return false;
    lastTime = nowSeconds;
    uniforms.uTime.value = nowSeconds;
    return true;
  }

  function clear() {
    if (st.disposed) return 0;
    const n = activeCount();
    for (let i = 0; i < capacity; i++) { aliveUntil[i] = -Infinity; aliveFrom[i] = Infinity; }
    iMeta.array.fill(0);
    markUpload();
    st.cleared += 1;
    return n;
  }

  function stats() {
    return {
      module: MODULE_ID, capacity, spawns: st.spawns, rejected: st.rejected, overwrites: st.overwrites,
      uploads: st.uploads, cleared: st.cleared, cursor: st.cursor, active: activeCount(), maxActive: st.maxActive,
      time: lastTime, disposeCalls: st.disposeCalls, disposed: st.disposed,
    };
  }

  function dispose() {
    if (disposedReport) { st.disposeCalls += 1; return disposedReport; }
    geometry.dispose();
    material.dispose();
    let texDisposed = false;
    if (ownsTexture && texture && typeof texture.dispose === 'function') { texture.dispose(); texDisposed = true; }
    for (let i = 0; i < capacity; i++) { aliveUntil[i] = -Infinity; aliveFrom[i] = Infinity; }
    st.disposed = true; st.disposeCalls += 1;
    disposedReport = Object.freeze({ disposed: true, kind: 'damage_text_system', capacity, textureDisposed: texDisposed, textureOwned: ownsTexture });
    return disposedReport;
  }

  return {
    kind: 'damage_text_system', module: MODULE_ID,
    capacity, maxGlyphs: MAX_GLYPHS_PER_TEXT, lineHeight: cfg.lineHeight,
    mesh, geometry, material, uniforms, texture, atlasCanvas,
    spawn, step, setTime, activeCount, clear, stats, dispose,
    isDisposed: () => disposedReport !== null,
    slotTime: (slot) => (isInt(slot) && slot >= 0 && slot < capacity ? { from: aliveFrom[slot], until: aliveUntil[slot] } : null),
  };
}

/* ════════════════════════════════════════════════════════════════════════
   ② 3D 공간 거리 마커 & NPC/시설 투영 브리지
   ════════════════════════════════════════════════════════════════════════ */
export const FACILITY_TYPES = Object.freeze(['blacksmith', 'goddess_shrine', 'town_gate', 'portal', 'boss', 'npc']);
export const FACILITY_CATALOG = Object.freeze({
  blacksmith: Object.freeze({ label: '대장간', icon: 'anvil', color: '#ffb057', priority: 60, anchorHeight: 2.6 }),
  goddess_shrine: Object.freeze({ label: '여신 성소', icon: 'shrine', color: '#ffd94a', priority: 70, anchorHeight: 3.4 }),
  town_gate: Object.freeze({ label: '성문', icon: 'gate', color: '#8fd0ff', priority: 50, anchorHeight: 4.2 }),
  portal: Object.freeze({ label: '포탈', icon: 'portal', color: '#8f9bff', priority: 65, anchorHeight: 2.6 }),
  boss: Object.freeze({ label: '보스', icon: 'boss', color: '#c98aff', priority: 80, anchorHeight: 3.0 }),
  npc: Object.freeze({ label: '주민', icon: 'npc', color: '#e6e9f2', priority: 30, anchorHeight: 2.0 }),
});

export const MARKER_SIZE_PRESETS = Object.freeze({
  compact: Object.freeze({ iconPx: 16, labelPx: 11, distancePx: 10, gapPx: 3, pillPadX: 5, pillPadY: 2.5, arrowPx: 12, hitRadiusPx: 26 }),
  standard: Object.freeze({ iconPx: 20, labelPx: 13, distancePx: 11.5, gapPx: 4, pillPadX: 6, pillPadY: 3, arrowPx: 14, hitRadiusPx: 30 }),
  large: Object.freeze({ iconPx: 26, labelPx: 15, distancePx: 13, gapPx: 5, pillPadX: 8, pillPadY: 4, arrowPx: 18, hitRadiusPx: 36 }),
});
export const MARKER_PRESET_NAMES = Object.freeze(['compact', 'standard', 'large']);
export const COMPACT_BREAKPOINT_PX = 520;

export function chooseMarkerPreset(viewport) {
  const w = viewport && isFiniteNum(viewport.width) ? viewport.width : 0;
  const h = viewport && isFiniteNum(viewport.height) ? viewport.height : 0;
  return Math.min(w, h) < COMPACT_BREAKPOINT_PX ? 'compact' : 'standard';
}

export const SPATIAL_BRIDGE_RANGES = Object.freeze({
  maxRangeMeters: Object.freeze({ min: 5, max: 500, def: 120 }),
  labelMaxMeters: Object.freeze({ min: 1, max: 500, def: 60 }),
});
export const SPATIAL_BRIDGE_OPTION_KEYS = Object.freeze({
  preset: 1, safeArea: 1, maxRangeMeters: 1, labelMaxMeters: 1, sortByPriority: 1, maxFacilities: 1,
});
export const MAX_FACILITIES = 48;
const SAFE_AREA_KEYS = Object.freeze({ top: 1, right: 1, bottom: 1, left: 1 });
const DEFAULT_SAFE_AREA = Object.freeze({ top: 64, right: 12, bottom: 100, left: 12 });
const FACILITY_ID_RE = /^[a-z][a-z0-9_]{2,31}$/;

export function formatDistance(meters) {
  if (!isFiniteNum(meters) || meters < 0) throw new RangeError('formatDistance: 0 이상 유한수');
  if (meters >= 1000) return (meters / 1000).toFixed(1) + 'km';
  return Math.round(meters) + 'm';
}

export function normalizeSpatialBridgeOptions(opts) {
  const o = checkKeys(opts, SPATIAL_BRIDGE_OPTION_KEYS, 'createSpatialMarkerBridge');
  const preset = enumOpt(o, 'preset', ['auto'].concat(MARKER_PRESET_NAMES), 'auto', 'createSpatialMarkerBridge');
  let safeArea = DEFAULT_SAFE_AREA;
  if (hasOwn(o, 'safeArea') && o.safeArea !== undefined) {
    checkKeys(o.safeArea, SAFE_AREA_KEYS, 'createSpatialMarkerBridge.safeArea');
    const sa = {};
    for (const k of ['top', 'right', 'bottom', 'left']) {
      const v = o.safeArea[k] === undefined ? DEFAULT_SAFE_AREA[k] : o.safeArea[k];
      if (!isFiniteNum(v) || v < 0 || v > 400) throw new RangeError('createSpatialMarkerBridge.safeArea.' + k + ': 0..400');
      sa[k] = v;
    }
    safeArea = Object.freeze(sa);
  }
  let maxRangeMeters = SPATIAL_BRIDGE_RANGES.maxRangeMeters.def;
  if (hasOwn(o, 'maxRangeMeters') && o.maxRangeMeters !== undefined) {
    if (!isFiniteNum(o.maxRangeMeters) || o.maxRangeMeters < SPATIAL_BRIDGE_RANGES.maxRangeMeters.min || o.maxRangeMeters > SPATIAL_BRIDGE_RANGES.maxRangeMeters.max) {
      throw new RangeError('createSpatialMarkerBridge.maxRangeMeters: ' + SPATIAL_BRIDGE_RANGES.maxRangeMeters.min + '..' + SPATIAL_BRIDGE_RANGES.maxRangeMeters.max);
    }
    maxRangeMeters = o.maxRangeMeters;
  }
  let labelMaxMeters = SPATIAL_BRIDGE_RANGES.labelMaxMeters.def;
  if (hasOwn(o, 'labelMaxMeters') && o.labelMaxMeters !== undefined) {
    if (!isFiniteNum(o.labelMaxMeters) || o.labelMaxMeters < SPATIAL_BRIDGE_RANGES.labelMaxMeters.min || o.labelMaxMeters > SPATIAL_BRIDGE_RANGES.labelMaxMeters.max) {
      throw new RangeError('createSpatialMarkerBridge.labelMaxMeters: ' + SPATIAL_BRIDGE_RANGES.labelMaxMeters.min + '..' + SPATIAL_BRIDGE_RANGES.labelMaxMeters.max);
    }
    labelMaxMeters = o.labelMaxMeters;
  }
  let maxFacilities = MAX_FACILITIES;
  if (hasOwn(o, 'maxFacilities') && o.maxFacilities !== undefined) {
    if (!isInt(o.maxFacilities) || o.maxFacilities < 1 || o.maxFacilities > MAX_FACILITIES) throw new RangeError('createSpatialMarkerBridge.maxFacilities');
    maxFacilities = o.maxFacilities;
  }
  return {
    preset, safeArea, maxRangeMeters, labelMaxMeters, maxFacilities,
    sortByPriority: o.sortByPriority === undefined ? true : !!o.sortByPriority,
  };
}

export function createSpatialMarkerBridge(THREE, opts) {
  requireTHREE(THREE, ['Vector3', 'PerspectiveCamera'], 'createSpatialMarkerBridge');
  const cfg = normalizeSpatialBridgeOptions(opts);
  const labelName = 'createSpatialMarkerBridge';
  const _view = new THREE.Vector3();
  const _ndc = new THREE.Vector3();

  const MAXM = cfg.maxFacilities;
  const entries = [];
  let markerCount = 0;
  const player = { x: 0, y: 0, z: 0 };
  const viewInfo = { width: 0, height: 0, preset: 'standard', presetName: 'standard' };
  const result = { preset: 'auto', resolvedPreset: 'standard', viewportWidth: 0, viewportHeight: 0, markers: entries, counts: { total: 0, visible: 0, onScreen: 0, clamped: 0, hidden: 0 } };
  const st = { registers: 0, projects: 0, rejected: 0, disposeCalls: 0, disposed: false };
  let disposedReport = null;

  function makeState(index) {
    return {
      id: '', type: 'blacksmith', label: '', icon: '', color: '#ffffff', priority: 0,
      world: { x: 0, y: 0, z: 0 }, anchorHeight: 2.5,
      distance: 0, distanceText: '',
      screenX: 0, screenY: 0, ndcX: 0, ndcY: 0, ndcZ: 0,
      visible: false, onScreen: false, clamped: false, behind: false,
      arrowX: 0, arrowY: 0, arrowAngle: 0,
      sizePx: 20, labelPx: 13, distancePx: 11.5, arrowPx: 14, hitRadiusPx: 30, opacity: 1,
      showLabel: false, showDistance: false, _index: index,
    };
  }

  function registerFacilities(list) {
    if (st.disposed) return -1;
    if (!Array.isArray(list)) throw new TypeError(labelName + '.registerFacilities: 배열이 필요합니다');
    if (list.length > MAXM) throw new RangeError(labelName + '.registerFacilities: 최대 ' + MAXM + '개');
    const next = [];
    for (let i = 0; i < list.length; i++) {
      const item = list[i];
      if (!isPlainObject(item)) throw new TypeError(labelName + '.registerFacilities[' + i + ']: 객체가 필요합니다');
      checkKeys(item, { id: 1, type: 1, position: 1, label: 1, active: 1 }, labelName + '.registerFacilities[' + i + ']');
      if (typeof item.id !== 'string' || !FACILITY_ID_RE.test(item.id)) throw new TypeError(labelName + '.registerFacilities[' + i + '].id');
      if (typeof item.type !== 'string' || !hasOwn(FACILITY_CATALOG, item.type)) throw new TypeError(labelName + '.registerFacilities[' + i + '].type');
      if (!isValidPosition(item.position)) throw new TypeError(labelName + '.registerFacilities[' + i + '].position');
      const cat = FACILITY_CATALOG[item.type];
      let labelText = cat.label;
      if (item.label !== undefined) {
        if (typeof item.label !== 'string' || item.label.length > 12 || !HANGUL_LABEL_RE.test(item.label)) {
          throw new TypeError(labelName + '.registerFacilities[' + i + '].label: 한글 라벨(≤12자)만 허용');
        }
        labelText = item.label;
      }
      if (next.some((e) => e.id === item.id)) throw new RangeError(labelName + '.registerFacilities: 중복 id — ' + item.id);
      const s = makeState(i);
      s.id = item.id; s.type = item.type; s.label = labelText; s.icon = cat.icon; s.color = cat.color; s.priority = cat.priority;
      s.world.x = item.position.x; s.world.y = item.position.y; s.world.z = item.position.z;
      s.anchorHeight = cat.anchorHeight;
      s.active = item.active === undefined ? true : !!item.active;
      next.push(s);
    }
    entries.length = 0;
    for (let i = 0; i < next.length; i++) { next[i]._index = i; entries.push(next[i]); }
    markerCount = entries.length;
    st.registers += 1;
    return markerCount;
  }

  function setPlayer(p) {
    if (!isValidPosition(p)) return false;
    player.x = p.x; player.y = p.y; player.z = p.z;
    return true;
  }
  function setActive(id, active) {
    for (let i = 0; i < markerCount; i++) if (entries[i].id === id) { entries[i].active = !!active; return true; }
    return false;
  }

  function project(camera, viewport) {
    if (st.disposed) return result;
    if (!camera || !camera.matrixWorldInverse || !camera.projectionMatrix) {
      st.rejected += 1;
      return result;
    }
    const w = viewport && isFiniteNum(viewport.width) ? viewport.width : 0;
    const h = viewport && isFiniteNum(viewport.height) ? viewport.height : 0;
    if (!(w > 0 && h > 0)) { st.rejected += 1; return result; }
    st.projects += 1;
    viewInfo.width = w; viewInfo.height = h;
    const resolved = cfg.preset === 'auto' ? chooseMarkerPreset(viewport) : cfg.preset;
    viewInfo.preset = resolved;
    const P = MARKER_SIZE_PRESETS[resolved];
    const sa = cfg.safeArea;
    let left = sa.left;
    let top = sa.top;
    let right = w - sa.right;
    let bottom = h - sa.bottom;
    if (right - left < 2) { left = w / 2; right = w / 2; }
    if (bottom - top < 2) { top = h / 2; bottom = h / 2; }
    const cx = (left + right) / 2;
    const cy = (top + bottom) / 2;
    const cameraNear = isFiniteNum(camera.near) && camera.near > 0 ? camera.near : 1e-3;

    let visible = 0; let onScreen = 0; let clampedCount = 0; let hidden = 0;
    for (let i = 0; i < markerCount; i++) {
      const s = entries[i];
      const dx = s.world.x - player.x;
      const dy = s.world.y - player.y;
      const dz = s.world.z - player.z;
      const dist = Math.sqrt(dx * dx + dy * dy + dz * dz);
      s.distance = dist;
      s.distanceText = formatDistance(dist);
      s.sizePx = P.iconPx; s.labelPx = P.labelPx; s.distancePx = P.distancePx; s.arrowPx = P.arrowPx; s.hitRadiusPx = P.hitRadiusPx;
      s.visible = false; s.onScreen = false; s.clamped = false; s.behind = false; s.showLabel = false; s.showDistance = false;
      s.opacity = 1;
      if (!s.active || dist > cfg.maxRangeMeters) { hidden += 1; continue; }
      s.visible = true;
      visible += 1;

      // 월드 앵커(머리 위) → 뷰 공간 → NDC
      const ax = s.world.x; const ay = s.world.y + s.anchorHeight; const az = s.world.z;
      _view.set(ax, ay, az).applyMatrix4(camera.matrixWorldInverse);
      const inFront = _view.z < -cameraNear;
      let rawX; let rawY;
      if (inFront) {
        _ndc.copy(_view).applyMatrix4(camera.projectionMatrix);
        s.ndcX = _ndc.x; s.ndcY = _ndc.y; s.ndcZ = _ndc.z;
        rawX = (_ndc.x * 0.5 + 0.5) * w;
        rawY = (1 - (_ndc.y * 0.5 + 0.5)) * h;
        s.behind = false;
      } else {
        s.behind = true;
        s.ndcX = 0; s.ndcY = 0; s.ndcZ = 2;
        // 뒤쪽 점: 뷰 공간 방향 그대로 화면 방향(오른쪽 +x, 화면 아래 −y)
        rawX = cx + _view.x;
        rawY = cy - _view.y;
      }
      const insideFrustum = inFront && Math.abs(_ndc.x) <= 1 && Math.abs(_ndc.y) <= 1 && _ndc.z >= -1 && _ndc.z <= 1;
      const insideSafe = insideFrustum && rawX >= left && rawX <= right && rawY >= top && rawY <= bottom;
      if (insideSafe) {
        s.screenX = rawX; s.screenY = rawY;
        s.onScreen = true; s.clamped = false;
        s.arrowX = 0; s.arrowY = 0; s.arrowAngle = 0;
        onScreen += 1;
      } else {
        let dirX = rawX - cx;
        let dirY = rawY - cy;
        if (!isFiniteNum(dirX) || !isFiniteNum(dirY) || (Math.abs(dirX) < 1e-6 && Math.abs(dirY) < 1e-6)) {
          dirX = 0; dirY = 1; // 정면 뒤(또는 정중앙) → 아래 화살표(뒤돌기)
        }
        if (!inFront) {
          // _view.x / −_view.y 합성값이 그대로 dir. 0 이면 아래.
          dirX = _view.x; dirY = -_view.y;
          if (Math.abs(dirX) < 1e-6 && Math.abs(dirY) < 1e-6) { dirX = 0; dirY = 1; }
        }
        const hw = (right - left) / 2;
        const hh = (bottom - top) / 2;
        const tx = dirX > 0 ? hw / dirX : dirX < 0 ? -hw / dirX : Infinity;
        const ty = dirY > 0 ? hh / dirY : dirY < 0 ? -hh / dirY : Infinity;
        const tt = Math.min(tx, ty);
        s.screenX = cx + dirX * tt;
        s.screenY = cy + dirY * tt;
        s.arrowX = s.screenX; s.arrowY = s.screenY;
        s.arrowAngle = Math.atan2(dirY, dirX);
        s.onScreen = false; s.clamped = true;
        if (!inFront) s.opacity = 0.85;
        clampedCount += 1;
      }
      s.showLabel = s.onScreen && !s.clamped && dist <= cfg.labelMaxMeters;
      s.showDistance = s.onScreen && !s.clamped;
    }

    if (cfg.sortByPriority && markerCount > 1) {
      // 우선순위 낮은 것부터(뒤) → 높은 것(앞) 순으로 안정 정렬(제자리 삽입 정렬, 할당 0).
      for (let i = 1; i < markerCount; i++) {
        const cur = entries[i];
        let j = i - 1;
        while (j >= 0 && entries[j].priority > cur.priority) { entries[j + 1] = entries[j]; j -= 1; }
        entries[j + 1] = cur;
      }
    }
    result.preset = cfg.preset;
    result.resolvedPreset = resolved;
    result.viewportWidth = w; result.viewportHeight = h;
    result.counts.total = markerCount; result.counts.visible = visible; result.counts.onScreen = onScreen;
    result.counts.clamped = clampedCount; result.counts.hidden = hidden;
    return result;
  }

  function hitTest(x, y) {
    if (!isFiniteNum(x) || !isFiniteNum(y)) return null;
    let bestId = null; let bestD = Infinity;
    // entries 는 그리는 순서(뒤 → 앞)다. 마지막에서 뒤로 훑어 같은 거리(근사 동률)면
    // 뒤에서 먼저 만난, 즉 앞에 그려진 마커가 이기게 한다.
    const tieEps = 1e-6;
    for (let i = markerCount - 1; i >= 0; i--) {
      const s = entries[i];
      if (!s.visible) continue;
      const dx = s.screenX - x; const dy = s.screenY - y;
      const d = Math.sqrt(dx * dx + dy * dy);
      if (d <= s.hitRadiusPx && d < bestD - tieEps) { bestD = d; bestId = s.id; }
    }
    return bestId;
  }
  function getMarker(id) {
    for (let i = 0; i < markerCount; i++) if (entries[i].id === id) return entries[i];
    return null;
  }
  function stats() {
    return {
      module: MODULE_ID, preset: cfg.preset, resolvedPreset: viewInfo.preset, markers: markerCount,
      registers: st.registers, projects: st.projects, rejected: st.rejected,
      visible: result.counts.visible, onScreen: result.counts.onScreen, clamped: result.counts.clamped,
      disposed: st.disposed,
    };
  }
  function dispose() {
    if (disposedReport) { st.disposeCalls += 1; return disposedReport; }
    entries.length = 0; markerCount = 0;
    st.disposed = true; st.disposeCalls += 1;
    disposedReport = Object.freeze({ disposed: true, kind: 'spatial_marker_bridge' });
    return disposedReport;
  }

  return {
    kind: 'spatial_marker_bridge', module: MODULE_ID,
    options: Object.freeze({ preset: cfg.preset, safeArea: cfg.safeArea, maxRangeMeters: cfg.maxRangeMeters, labelMaxMeters: cfg.labelMaxMeters, sortByPriority: cfg.sortByPriority }),
    registerFacilities, setPlayer, setActive, project, hitTest, getMarker, stats, dispose,
    isDisposed: () => disposedReport !== null,
    view: result,
  };
}

/* ════════════════════════════════════════════════════════════════════════
   ③ 고정밀 미니맵 레이더 투영기 (10Hz 스로틀 · 고정 슬롯 버퍼)
   ════════════════════════════════════════════════════════════════════════ */
export const RADAR_TYPES = Object.freeze(['player', 'ally', 'enemy', 'elite', 'boss', 'facility']);
export const RADAR_STYLES = Object.freeze({
  player: Object.freeze({ color: '#63d7ff', shape: 'arrow', radiusPx: 4.6, priority: 100 }),
  ally: Object.freeze({ color: '#5fe08c', shape: 'dot', radiusPx: 2.8, priority: 40 }),
  enemy: Object.freeze({ color: '#ff5b4c', shape: 'dot', radiusPx: 2.6, priority: 20 }),
  elite: Object.freeze({ color: '#ffa22e', shape: 'diamond', radiusPx: 3.8, priority: 60 }),
  boss: Object.freeze({ color: '#c46bff', shape: 'ring', radiusPx: 5.6, priority: 80 }),
  facility: Object.freeze({ color: '#ffd94a', shape: 'square', radiusPx: 3.0, priority: 50 }),
});
const RADAR_TYPE_INDEX = new Map(RADAR_TYPES.map((t, i) => [t, i]));
export const MAX_RADAR_ENTITIES = 128;
export const RADAR_OPTION_KEYS = Object.freeze({ capacity: 1, rangeMeters: 1, updateHz: 1, radiusPx: 1 });
export const RADAR_RANGES = Object.freeze({
  capacity: Object.freeze({ min: 8, max: MAX_RADAR_ENTITIES, def: MAX_RADAR_ENTITIES }),
  rangeMeters: Object.freeze({ min: 5, max: 200, def: 40 }),
  updateHz: Object.freeze({ min: 1, max: 30, def: 10 }),
  radiusPx: Object.freeze({ min: 16, max: 200, def: 68 }),
});

export function normalizeRadarOptions(opts) {
  const o = checkKeys(opts, RADAR_OPTION_KEYS, 'createMinimapRadar');
  const capacity = numOpt(o, 'capacity', RADAR_RANGES.capacity, 'createMinimapRadar');
  const updateHz = numOpt(o, 'updateHz', RADAR_RANGES.updateHz, 'createMinimapRadar');
  let rangeMeters = RADAR_RANGES.rangeMeters.def;
  if (hasOwn(o, 'rangeMeters') && o.rangeMeters !== undefined) {
    if (!isFiniteNum(o.rangeMeters) || o.rangeMeters < RADAR_RANGES.rangeMeters.min || o.rangeMeters > RADAR_RANGES.rangeMeters.max) throw new RangeError('createMinimapRadar.rangeMeters');
    rangeMeters = o.rangeMeters;
  }
  let radiusPx = RADAR_RANGES.radiusPx.def;
  if (hasOwn(o, 'radiusPx') && o.radiusPx !== undefined) {
    if (!isFiniteNum(o.radiusPx) || o.radiusPx < RADAR_RANGES.radiusPx.min || o.radiusPx > RADAR_RANGES.radiusPx.max) throw new RangeError('createMinimapRadar.radiusPx');
    radiusPx = o.radiusPx;
  }
  return { capacity, rangeMeters, updateHz, radiusPx, intervalMs: 1000 / updateHz };
}

// 월드 오프셋(dx: 동쪽+, dz: 남쪽+) → 레이더 원점 기준 px. 북쪽(−z)=위(화면 −y).
// cameraYaw = three.js 카메라 rotation.y (0 = 북쪽 응시, + = 왼쪽으로 회전) → 전방이 항상 위.
export function projectRadarOffset(dx, dz, rangeMeters, radiusPx, cameraYaw) {
  const yaw = cameraYaw === undefined ? 0 : cameraYaw;
  const cosY = Math.cos(yaw);
  const sinY = Math.sin(yaw);
  const sx = dx * cosY - dz * sinY; // 레이더 오른쪽(+x)
  const sy = dx * sinY + dz * cosY; // 레이더 아래(+y, 남쪽)
  const dist = Math.sqrt(dx * dx + dz * dz);
  const pxPerMeter = radiusPx / rangeMeters;
  let x = sx * pxPerMeter;
  let y = sy * pxPerMeter;
  let clamped = false;
  if (dist > rangeMeters) {
    const k = radiusPx / dist;
    x = sx * k;
    y = sy * k;
    clamped = true;
  }
  return { x: round6(x), y: round6(y), distance: dist, clamped };
}

export function createMinimapRadar(opts) {
  const cfg = normalizeRadarOptions(opts);
  const cap = cfg.capacity;
  // 입력 슬롯(고정 버퍼)
  const inType = new Uint8Array(cap);
  const inX = new Float32Array(cap);
  const inZ = new Float32Array(cap);
  const inAlive = new Uint8Array(cap);
  // 정렬 키(우선순위) 버퍼 — 갱신마다 새로 만들지 않고 재사용(갱신당 할당 0)
  const sortKeyPrio = new Uint8Array(cap + 1);
  let entityCount = 0;
  const player = { x: 0, z: 0, yaw: 0 };

  // 출력 블립 버퍼(업데이트당 재사용 · 할당 0) — 선수 1 + 엔티티 cap
  const outCap = cap + 1;
  const blip = {
    count: 0,
    xs: new Float32Array(outCap), ys: new Float32Array(outCap),
    types: new Uint8Array(outCap), clamped: new Uint8Array(outCap),
    dists: new Float32Array(outCap), alphas: new Float32Array(outCap),
    order: new Int16Array(outCap),
  };
  const blipView = { type: 'player', x: 0, y: 0, clamped: false, distance: 0, alpha: 1, priority: 100 };
  const st = { updates: 0, throttled: 0, dropped: 0, rejected: 0, disposeCalls: 0, disposed: false, lastUpdateMs: null };
  let disposedReport = null;

  function setPlayer(p) {
    if (!isPlainObject(p) || !isFiniteNum(p.x) || !isFiniteNum(p.z) || Math.abs(p.x) > 10000 || Math.abs(p.z) > 10000) return false;
    if (p.yaw !== undefined && (!isFiniteNum(p.yaw) || Math.abs(p.yaw) > 1e4)) return false;
    player.x = p.x; player.z = p.z; player.yaw = p.yaw === undefined ? 0 : p.yaw;
    return true;
  }

  // setEntities([{ type, x, z, alive? }]) — cap 초과분은 drop 카운트, 잘못된 항목은 예외(원자적: 아무것도 바꾸지 않음).
  function setEntities(list) {
    if (st.disposed) return -1;
    if (!Array.isArray(list)) throw new TypeError('createMinimapRadar.setEntities: 배열이 필요합니다');
    let n = 0;
    for (let i = 0; i < list.length; i++) {
      const e = list[i];
      if (!isPlainObject(e)) throw new TypeError('setEntities[' + i + ']: 객체가 필요합니다');
      if (typeof e.type !== 'string' || !RADAR_TYPE_INDEX.has(e.type)) throw new TypeError('setEntities[' + i + '].type');
      if (!isFiniteNum(e.x) || !isFiniteNum(e.z) || Math.abs(e.x) > 10000 || Math.abs(e.z) > 10000) throw new RangeError('setEntities[' + i + '].좌표');
      n += 1;
    }
    const use = Math.min(n, cap);
    for (let i = 0; i < use; i++) {
      const e = list[i];
      inType[i] = RADAR_TYPE_INDEX.get(e.type);
      inX[i] = e.x; inZ[i] = e.z;
      inAlive[i] = e.alive === undefined || e.alive ? 1 : 0;
    }
    entityCount = use;
    st.dropped = Math.max(0, n - cap);
    return use;
  }

  function recompute() {
    const yaw = player.yaw;
    const cosY = Math.cos(yaw);
    const sinY = Math.sin(yaw);
    const pxPerMeter = cfg.radiusPx / cfg.rangeMeters;
    let count = 0;
    // ① 선수 블립(원점 · 전방 화살표)
    blip.xs[0] = 0; blip.ys[0] = 0; blip.types[0] = 0; blip.clamped[0] = 0; blip.dists[0] = 0; blip.alphas[0] = 1;
    sortKeyPrio[0] = 100; // player
    count = 1;
    for (let i = 0; i < entityCount; i++) {
      if (!inAlive[i]) continue;
      const dx = inX[i] - player.x;
      const dz = inZ[i] - player.z;
      const sx = dx * cosY - dz * sinY;
      const sy = dx * sinY + dz * cosY;
      const dist = Math.sqrt(dx * dx + dz * dz);
      let x = sx * pxPerMeter;
      let y = sy * pxPerMeter;
      let clampedFlag = 0;
      let alpha = 1;
      if (dist > cfg.rangeMeters) {
        const k = cfg.radiusPx / dist;
        x = sx * k; y = sy * k;
        clampedFlag = 1; alpha = 0.6;
      }
      const ti = inType[i];
      blip.xs[count] = x; blip.ys[count] = y; blip.types[count] = ti; blip.clamped[count] = clampedFlag;
      blip.dists[count] = dist; blip.alphas[count] = alpha;
      sortKeyPrio[count] = RADAR_STYLES[RADAR_TYPES[ti]].priority;
      count += 1;
    }
    // ② 우선순위 오름차순 안정 정렬(그리는 순서) — 삽입 정렬, 할당 0
    for (let i = 0; i < count; i++) blip.order[i] = i;
    for (let i = 1; i < count; i++) {
      const cur = blip.order[i];
      const curP = sortKeyPrio[cur];
      let j = i - 1;
      while (j >= 0 && sortKeyPrio[blip.order[j]] > curP) { blip.order[j + 1] = blip.order[j]; j -= 1; }
      blip.order[j + 1] = cur;
    }
    blip.count = count;
  }

  // 10Hz 스로틀: 마지막 갱신에서 intervalMs 가 지나야만 재계산. 첫 호출·역행·강제는 갱신.
  function update(nowMs) {
    if (st.disposed || !isFiniteNum(nowMs)) return false;
    if (st.lastUpdateMs !== null && nowMs >= st.lastUpdateMs && (nowMs - st.lastUpdateMs) < cfg.intervalMs - 1e-6) {
      st.throttled += 1;
      return false;
    }
    recompute();
    st.lastUpdateMs = nowMs;
    st.updates += 1;
    return true;
  }
  function forceUpdate(nowMs) {
    if (st.disposed || !isFiniteNum(nowMs)) return false;
    recompute();
    st.lastUpdateMs = nowMs;
    st.updates += 1;
    return true;
  }

  function getBlip(i) {
    if (!isInt(i) || i < 0 || i >= blip.count) return null;
    const k = blip.order[i];
    blipView.type = RADAR_TYPES[blip.types[k]];
    blipView.x = blip.xs[k]; blipView.y = blip.ys[k];
    blipView.clamped = blip.clamped[k] === 1;
    blipView.distance = blip.dists[k]; blipView.alpha = blip.alphas[k];
    blipView.priority = RADAR_STYLES[blipView.type].priority;
    return blipView;
  }
  function blips() { return blip; }
  function stats() {
    return {
      module: MODULE_ID, capacity: cap, entities: entityCount, blips: blip.count,
      rangeMeters: cfg.rangeMeters, radiusPx: cfg.radiusPx, updateHz: cfg.updateHz, intervalMs: cfg.intervalMs,
      updates: st.updates, throttled: st.throttled, dropped: st.dropped, rejected: st.rejected,
      lastUpdateMs: st.lastUpdateMs, disposed: st.disposed,
    };
  }
  function dispose() {
    if (disposedReport) { st.disposeCalls += 1; return disposedReport; }
    entityCount = 0; blip.count = 0;
    st.disposed = true; st.disposeCalls += 1;
    disposedReport = Object.freeze({ disposed: true, kind: 'minimap_radar' });
    return disposedReport;
  }
  function reset() {
    entityCount = 0; blip.count = 0; st.lastUpdateMs = null; st.dropped = 0;
    player.x = 0; player.z = 0; player.yaw = 0;
  }

  return {
    kind: 'minimap_radar', module: MODULE_ID, options: Object.freeze({ capacity: cap, rangeMeters: cfg.rangeMeters, updateHz: cfg.updateHz, radiusPx: cfg.radiusPx }),
    setPlayer, setEntities, update, forceUpdate, getBlip, blips, stats, dispose, reset,
    isDisposed: () => disposedReport !== null,
  };
}

// 단일 2D 캔버스 레이어 페인터 — 종류별 경로를 묶어 fill 1회씩. ctx 는 CanvasRenderingContext2D 호환.
export function drawRadar2D(ctx, radar, layout) {
  if (!ctx || typeof ctx.beginPath !== 'function') throw new TypeError('drawRadar2D: 2D 컨텍스트가 필요합니다');
  if (!radar || typeof radar.blips !== 'function') throw new TypeError('drawRadar2D: minimap radar 가 필요합니다');
  const L = layout || {};
  const cx = isFiniteNum(L.cx) ? L.cx : 0;
  const cy = isFiniteNum(L.cy) ? L.cy : 0;
  const radius = isFiniteNum(L.radiusPx) ? L.radiusPx : radar.options.radiusPx;
  const showSweep = !!L.showSweep;
  const bl = radar.blips();
  const drawStats = { fills: 0, strokes: 0, blips: bl.count };

  // ① 배경 원 + 테두리 + 거리 링(절반·최대)
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, TAU);
  ctx.closePath();
  ctx.fillStyle = 'rgba(7,11,19,0.74)';
  ctx.fill(); drawStats.fills += 1;
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = 'rgba(150,178,232,0.55)';
  ctx.stroke(); drawStats.strokes += 1;
  ctx.beginPath();
  ctx.arc(cx, cy, radius * 0.5, 0, TAU);
  ctx.strokeStyle = 'rgba(150,178,232,0.22)';
  ctx.lineWidth = 1;
  ctx.stroke(); drawStats.strokes += 1;
  if (showSweep) {
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx, cy - radius);
    ctx.strokeStyle = 'rgba(120,200,255,0.20)';
    ctx.stroke(); drawStats.strokes += 1;
  }

  // ② 종류별 묶음 fill (RADAR_TYPES 순)
  for (let t = 0; t < RADAR_TYPES.length; t++) {
    const type = RADAR_TYPES[t];
    const style = RADAR_STYLES[type];
    if (type === 'player') continue; // 선수는 마지막에 화살표로
    let has = false;
    ctx.beginPath();
    for (let i = 0; i < bl.count; i++) {
      const k = bl.order[i];
      if (bl.types[k] !== t) continue;
      has = true;
      const x = cx + bl.xs[k];
      const y = cy + bl.ys[k];
      const r = style.radiusPx;
      if (style.shape === 'dot') {
        ctx.moveTo(x + r, y);
        ctx.arc(x, y, r, 0, TAU);
      } else if (style.shape === 'diamond') {
        ctx.moveTo(x, y - r * 1.25); ctx.lineTo(x + r, y); ctx.lineTo(x, y + r * 1.25); ctx.lineTo(x - r, y); ctx.closePath();
      } else if (style.shape === 'square') {
        ctx.rect(x - r, y - r, r * 2, r * 2);
      } else if (style.shape === 'ring') {
        ctx.moveTo(x + r, y);
        ctx.arc(x, y, r, 0, TAU, false);
        ctx.moveTo(x + r * 0.45, y);
        ctx.arc(x, y, r * 0.45, 0, TAU, true);
      }
    }
    if (has) {
      ctx.fillStyle = style.color;
      if (style.shape === 'ring' && typeof ctx.fill === 'function') {
        // 링은 evenodd 로 구멍 유지(목 컨텍스트는 fill(rule) 인자 무시)
        try { ctx.fill('evenodd'); } catch (e) { ctx.fill(); }
      } else {
        ctx.fill();
      }
      drawStats.fills += 1;
    }
  }

  // ③ 선수 화살표 — 블립 0번(원점). 카메라 yaw 와 무관하게 레이더 전방=위.
  ctx.beginPath();
  const pr = RADAR_STYLES.player.radiusPx;
  ctx.moveTo(cx, cy - pr * 1.7);
  ctx.lineTo(cx + pr * 1.15, cy + pr * 1.25);
  ctx.lineTo(cx, cy + pr * 0.45);
  ctx.lineTo(cx - pr * 1.15, cy + pr * 1.25);
  ctx.closePath();
  ctx.fillStyle = RADAR_STYLES.player.color;
  ctx.fill(); drawStats.fills += 1;
  ctx.restore();
  return drawStats;
}

/* ════════════════════════════════════════════════════════════════════════
   공개 묶음
   ════════════════════════════════════════════════════════════════════════ */
export const SHADER_SOURCES = Object.freeze({
  damageTextVertex: DAMAGE_TEXT_VERTEX_SHADER,
  damageTextFragment: DAMAGE_TEXT_FRAGMENT_SHADER,
});

export default {
  MODULE_ID, MODULE_VERSION,
  ATLAS_COLS, ATLAS_ROWS, ATLAS_CELLS, ATLAS_CELL_PX, ATLAS_SIZE_PX, ATLAS_DRAW_MARGIN_PX, ATLAS_UV_INSET_PX,
  GLYPH_ADV_DEN, GLYPH_PACK_DIV, GLYPH_COUNT, GLYPH_TABLE,
  glyphByKey, packGlyphRef, unpackGlyphRef, glyphRefOf, atlasCellPixelRect, atlasUVRect, validateGlyphCatalog, drawGlyphAtlas,
  MAX_DAMAGE_SLOTS, MAX_GLYPHS_PER_TEXT, MAX_DAMAGE_VALUE, DAMAGE_MOTION, DAMAGE_TEXT_KINDS, DAMAGE_TEXT_PRESETS,
  validateDamageTextCatalog, formatDamageNumber, composeGlyphSequence, evaluateDamageTextMotion,
  DAMAGE_TEXT_VERTEX_SHADER, DAMAGE_TEXT_FRAGMENT_SHADER, DAMAGE_TEXT_OPTION_KEYS, DAMAGE_TEXT_RANGES, normalizeDamageTextOptions,
  createDamageTextSystem,
  FACILITY_TYPES, FACILITY_CATALOG, MARKER_SIZE_PRESETS, MARKER_PRESET_NAMES, COMPACT_BREAKPOINT_PX, chooseMarkerPreset,
  SPATIAL_BRIDGE_RANGES, SPATIAL_BRIDGE_OPTION_KEYS, MAX_FACILITIES, formatDistance, normalizeSpatialBridgeOptions, createSpatialMarkerBridge,
  RADAR_TYPES, RADAR_STYLES, MAX_RADAR_ENTITIES, RADAR_OPTION_KEYS, RADAR_RANGES, normalizeRadarOptions,
  projectRadarOffset, createMinimapRadar, drawRadar2D,
  SHADER_SOURCES,
};
