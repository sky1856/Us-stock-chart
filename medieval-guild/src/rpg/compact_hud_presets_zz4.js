// ZZ4: 컴팩트 전투 HUD / 스킬 휠 슬롯 배치 프리셋 (독립 데이터·순수 로직 모듈)
// 배정: PR #1 댓글 7891381858 ZZ4 — 상단 바·하단 8슬롯·우하단 원형 휠 좌표·아이콘 키.
// 기존 파일 수정 0, DOM/Math.random 없음. 숫자는 테스트 가설이며 본편 통합·실기기 표시는 미검증.
// 오염 입력은 descriptor 스냅샷으로 fail-closed 처리한다(getter 미실행).

export const VERIFICATION_LEVELS = Object.freeze({
  module: 'module-qa-only',
  integration: 'unverified',
  device: 'unverified',
});

// 아이콘 키 등록 목록. 슬롯에는 이 목록의 키만 배치할 수 있다.
export const ICON_KEYS = Object.freeze([
  'skill_basic', 'skill_2', 'skill_3', 'skill_4',
  'skill_5', 'skill_6', 'skill_7', 'skill_ultimate',
  'potion_hp', 'potion_mp', 'dash', 'guard',
  'interact', 'map', 'bag', 'quest', 'settings', 'empty',
]);
const ICON_KEY_SET = new Set(ICON_KEYS);

// 현재 직업만 허용한다. archer는 엔진 별칭, paladin은 미래 직업이라 거부한다.
export const CLASS_IDS = Object.freeze(['warrior', 'mage', 'rogue', 'ranger']);
const CLASS_SET = new Set(CLASS_IDS);

export const BOTTOM_SLOT_COUNT = 8;
export const WHEEL_RING_SLOT_COUNT = 6;
export const MIN_TOUCH_PX = 44; // 최소 터치 타깃. 이보다 작은 슬롯 프리셋은 거부한다.
const MAX_VIEWPORT_PX = 10000;
const MAX_LABEL_CHARS = 20;

const TOP_SEGMENT_IDS = Object.freeze(['hp', 'mp', 'xp', 'boss']);
const TOP_SEGMENT_SET = new Set(TOP_SEGMENT_IDS);

// 프리셋: design은 기준 해상도(px), 좌표·크기는 planLayout이 실제 뷰포트+safe-area로 환산한다.
// bottom: 하단 8슬롯(시각 크기=터치 크기), wheel: 우하단 원형 휠(링 6슬롯 + 중앙 궁극기).
export const HUD_PRESETS = Object.freeze([
  Object.freeze({
    id: 'zz4_compact_portrait',
    label: '콤팩트 세로',
    orientation: 'portrait',
    design: Object.freeze({ width: 390, height: 844 }),
    topBar: Object.freeze({
      height: 44,
      segments: Object.freeze([
        Object.freeze({ id: 'hp', ratio: 0.42 }),
        Object.freeze({ id: 'mp', ratio: 0.28 }),
        Object.freeze({ id: 'xp', ratio: 0.18 }),
        Object.freeze({ id: 'boss', ratio: 0.12 }),
      ]),
    }),
    bottom: Object.freeze({ slotSize: 44, gap: 4, marginBottom: 12 }),
    wheel: Object.freeze({ ringRadius: 54, slotSize: 44, gapAboveBottom: 10, marginRight: 12 }),
    bottomIcons: Object.freeze([
      'skill_basic', 'skill_2', 'skill_3', 'skill_4',
      'skill_5', 'skill_6', 'skill_7', 'skill_ultimate',
    ]),
    wheelIcons: Object.freeze(['potion_hp', 'potion_mp', 'dash', 'guard', 'interact', 'map']),
    wheelCenterIcon: 'skill_ultimate',
  }),
  Object.freeze({
    id: 'zz4_compact_landscape',
    label: '콤팩트 가로',
    orientation: 'landscape',
    design: Object.freeze({ width: 844, height: 390 }),
    topBar: Object.freeze({
      height: 36,
      segments: Object.freeze([
        Object.freeze({ id: 'hp', ratio: 0.42 }),
        Object.freeze({ id: 'mp', ratio: 0.28 }),
        Object.freeze({ id: 'xp', ratio: 0.18 }),
        Object.freeze({ id: 'boss', ratio: 0.12 }),
      ]),
    }),
    bottom: Object.freeze({ slotSize: 48, gap: 6, marginBottom: 10 }),
    wheel: Object.freeze({ ringRadius: 56, slotSize: 44, gapAboveBottom: 8, marginRight: 14 }),
    bottomIcons: Object.freeze([
      'skill_basic', 'skill_2', 'skill_3', 'skill_4',
      'skill_5', 'skill_6', 'skill_7', 'skill_ultimate',
    ]),
    wheelIcons: Object.freeze(['potion_hp', 'potion_mp', 'dash', 'guard', 'interact', 'bag']),
    wheelCenterIcon: 'skill_ultimate',
  }),
  Object.freeze({
    id: 'zz4_tablet',
    label: '태블릿',
    orientation: 'portrait',
    design: Object.freeze({ width: 820, height: 1180 }),
    topBar: Object.freeze({
      height: 52,
      segments: Object.freeze([
        Object.freeze({ id: 'hp', ratio: 0.42 }),
        Object.freeze({ id: 'mp', ratio: 0.28 }),
        Object.freeze({ id: 'xp', ratio: 0.18 }),
        Object.freeze({ id: 'boss', ratio: 0.12 }),
      ]),
    }),
    bottom: Object.freeze({ slotSize: 56, gap: 8, marginBottom: 16 }),
    wheel: Object.freeze({ ringRadius: 68, slotSize: 52, gapAboveBottom: 14, marginRight: 18 }),
    bottomIcons: Object.freeze([
      'skill_basic', 'skill_2', 'skill_3', 'skill_4',
      'skill_5', 'skill_6', 'skill_7', 'skill_ultimate',
    ]),
    wheelIcons: Object.freeze(['potion_hp', 'potion_mp', 'dash', 'guard', 'interact', 'quest']),
    wheelCenterIcon: 'skill_ultimate',
  }),
]);

// ---- descriptor 스냅샷 (getter 미실행, 비열거 접근자·미등록 키 거부) ----
function snapObject(value, allowedKeys) {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return null;
  const proto = Object.getPrototypeOf(value);
  if (proto !== Object.prototype && proto !== null) return null;
  const allowed = new Set(allowedKeys);
  const out = {};
  for (const [key, desc] of Object.entries(Object.getOwnPropertyDescriptors(value))) {
    if (!allowed.has(key)) return null;
    if (!('value' in desc)) return null; // accessor: 호출하지 않고 거부
    out[key] = desc.value;
  }
  for (const key of allowedKeys) {
    if (!(key in out)) return null; // 필수 키 누락
  }
  return out;
}

function snapArray(value, maxLength) {
  if (!Array.isArray(value)) return null;
  const descs = Object.getOwnPropertyDescriptors(value);
  const lenDesc = descs.length;
  if (!lenDesc || !('value' in lenDesc)) return null;
  const len = lenDesc.value;
  if (!Number.isInteger(len) || len < 0 || len > maxLength) return null;
  const out = new Array(len);
  for (const [key, desc] of Object.entries(descs)) {
    if (key === 'length') continue;
    const idx = Number(key);
    if (!Number.isInteger(idx) || String(idx) !== key || idx < 0 || idx >= len) return null;
    if (!('value' in desc)) return null;
    out[idx] = desc.value;
  }
  for (let i = 0; i < len; i += 1) {
    if (!(i in out)) return null; // sparse hole 거부
  }
  return out;
}

function isBoundedNumber(v, min, max) {
  return typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max;
}

function isKoreanLabel(v) {
  return typeof v === 'string'
    && v.length >= 1 && v.length <= MAX_LABEL_CHARS
    && /[가-힣]/.test(v)
    && !/^\d+$/.test(v);
}

function isPresetId(v) {
  return typeof v === 'string' && /^zz4_[a-z0-9_]+$/.test(v);
}

function validateIconList(value, expectedCount, reasons, field) {
  const icons = snapArray(value, expectedCount);
  if (!icons || icons.length !== expectedCount) {
    reasons.push(`${field}_invalid`);
    return null;
  }
  const seen = new Set();
  for (const icon of icons) {
    if (typeof icon !== 'string' || !ICON_KEY_SET.has(icon)) {
      reasons.push(`${field}_unregistered_icon`);
      return null;
    }
    if (icon !== 'empty') {
      if (seen.has(icon)) {
        reasons.push(`${field}_duplicate_icon`);
        return null;
      }
      seen.add(icon);
    }
  }
  return icons;
}

export function validatePreset(preset) {
  const reasons = [];
  const p = snapObject(preset, [
    'id', 'label', 'orientation', 'design', 'topBar', 'bottom', 'wheel',
    'bottomIcons', 'wheelIcons', 'wheelCenterIcon',
  ]);
  if (!p) return { ok: false, reasons: ['preset_invalid'] };
  if (!isPresetId(p.id)) reasons.push('id_invalid');
  if (!isKoreanLabel(p.label)) reasons.push('label_invalid');
  if (p.orientation !== 'portrait' && p.orientation !== 'landscape') reasons.push('orientation_invalid');

  const design = snapObject(p.design, ['width', 'height']);
  if (!design
    || !isBoundedNumber(design.width, 320, MAX_VIEWPORT_PX)
    || !isBoundedNumber(design.height, 320, MAX_VIEWPORT_PX)) {
    reasons.push('design_invalid');
  } else if (p.orientation === 'portrait' && design.width > design.height) {
    reasons.push('orientation_mismatch');
  } else if (p.orientation === 'landscape' && design.width < design.height) {
    reasons.push('orientation_mismatch');
  }

  const topBar = snapObject(p.topBar, ['height', 'segments']);
  if (!topBar || !isBoundedNumber(topBar.height, 24, 96)) {
    reasons.push('top_bar_invalid');
  } else {
    const segments = snapArray(topBar.segments, TOP_SEGMENT_IDS.length);
    if (!segments || segments.length !== TOP_SEGMENT_IDS.length) {
      reasons.push('top_segments_invalid');
    } else {
      let ratioSum = 0;
      const seen = new Set();
      for (const raw of segments) {
        const seg = snapObject(raw, ['id', 'ratio']);
        if (!seg || !TOP_SEGMENT_SET.has(seg.id) || seen.has(seg.id)
          || !isBoundedNumber(seg.ratio, 0.01, 1)) {
          reasons.push('top_segment_invalid');
          break;
        }
        seen.add(seg.id);
        ratioSum += seg.ratio;
      }
      if (ratioSum > 1 + 1e-9) reasons.push('top_segment_ratio_over');
      if (Math.abs(ratioSum - 1) > 1e-9) reasons.push('top_segment_ratio_sum');
    }
  }

  const bottom = snapObject(p.bottom, ['slotSize', 'gap', 'marginBottom']);
  if (!bottom
    || !isBoundedNumber(bottom.slotSize, MIN_TOUCH_PX, 96)
    || !isBoundedNumber(bottom.gap, 0, 32)
    || !isBoundedNumber(bottom.marginBottom, 0, 64)) {
    reasons.push('bottom_invalid');
  } else if (design) {
    const rowWidth = BOTTOM_SLOT_COUNT * bottom.slotSize + (BOTTOM_SLOT_COUNT - 1) * bottom.gap;
    if (rowWidth > design.width) reasons.push('bottom_row_too_wide');
  }

  const wheel = snapObject(p.wheel, ['ringRadius', 'slotSize', 'gapAboveBottom', 'marginRight']);
  if (!wheel
    || !isBoundedNumber(wheel.slotSize, MIN_TOUCH_PX, 96)
    || !isBoundedNumber(wheel.ringRadius, 1, 256)
    || !isBoundedNumber(wheel.gapAboveBottom, 0, 64)
    || !isBoundedNumber(wheel.marginRight, 0, 64)) {
    reasons.push('wheel_invalid');
  } else {
    // 링 인접 슬롯(60도) 중심 거리 = ringRadius, 중앙-링 거리 = ringRadius.
    // 겹치지 않으려면 ringRadius >= slotSize 여야 한다.
    if (wheel.ringRadius < wheel.slotSize) reasons.push('wheel_slots_overlap');
    if (design) {
      const wheelDiameter = 2 * (wheel.ringRadius + wheel.slotSize / 2);
      if (wheelDiameter + wheel.marginRight > design.width) reasons.push('wheel_too_wide');
    }
  }

  validateIconList(p.bottomIcons, BOTTOM_SLOT_COUNT, reasons, 'bottom_icons');
  validateIconList(p.wheelIcons, WHEEL_RING_SLOT_COUNT, reasons, 'wheel_icons');
  if (typeof p.wheelCenterIcon !== 'string' || !ICON_KEY_SET.has(p.wheelCenterIcon)
    || p.wheelCenterIcon === 'empty') {
    reasons.push('wheel_center_icon_invalid');
  }
  // 궁극기는 하단 마지막 슬롯과 휠 중앙에만 둔다.
  const bottomIcons = snapArray(p.bottomIcons, BOTTOM_SLOT_COUNT);
  if (bottomIcons && bottomIcons.length === BOTTOM_SLOT_COUNT) {
    if (bottomIcons[BOTTOM_SLOT_COUNT - 1] !== 'skill_ultimate') reasons.push('ultimate_slot_invalid');
    if (bottomIcons.slice(0, BOTTOM_SLOT_COUNT - 1).includes('skill_ultimate')) {
      reasons.push('ultimate_slot_invalid');
    }
  }
  if (p.wheelCenterIcon !== 'skill_ultimate') reasons.push('wheel_center_not_ultimate');

  return { ok: reasons.length === 0, reasons };
}

export function validateCatalog(presets = HUD_PRESETS) {
  const reasons = [];
  const list = snapArray(presets, 64);
  if (!list || list.length === 0) return { ok: false, reasons: ['catalog_invalid'] };
  const seenIds = new Set();
  const orientations = new Set();
  for (const preset of list) {
    const result = validatePreset(preset);
    if (!result.ok) reasons.push(...result.reasons);
    const p = snapObject(preset, [
      'id', 'label', 'orientation', 'design', 'topBar', 'bottom', 'wheel',
      'bottomIcons', 'wheelIcons', 'wheelCenterIcon',
    ]);
    if (p) {
      if (seenIds.has(p.id)) reasons.push('duplicate_preset_id');
      seenIds.add(p.id);
      orientations.add(p.orientation);
    }
  }
  if (!orientations.has('portrait') || !orientations.has('landscape')) {
    reasons.push('orientation_coverage_missing');
  }
  return { ok: reasons.length === 0, reasons };
}

export function getPreset(id) {
  if (!isPresetId(id)) return null;
  return HUD_PRESETS.find((p) => p.id === id) ?? null;
}

export function listPresets() {
  return HUD_PRESETS.map((p) => ({ id: p.id, label: p.label, orientation: p.orientation }));
}

function round2(v) {
  return Math.round(v * 100) / 100;
}

function rect(x, y, width, height) {
  return { x: round2(x), y: round2(y), width: round2(width), height: round2(height) };
}

function rectsOverlap(a, b) {
  return a.x < b.x + b.width && b.x < a.x + a.width
    && a.y < b.y + b.height && b.y < a.y + a.height;
}

// 실제 뷰포트 + safe-area 기준 좌표 환산. 터치 타깃을 줄여 억지로 맞추지 않고,
// 들어가지 않으면 ok:false 로 거부한다(fail-closed).
export function planLayout(input) {
  const reasons = [];
  const inp = snapObject(input, ['presetId', 'viewport', 'safeArea']);
  if (!inp) return { ok: false, reasons: ['input_invalid'] };
  const preset = getPreset(inp.presetId);
  if (!preset) return { ok: false, reasons: ['preset_unregistered'] };

  const viewport = snapObject(inp.viewport, ['width', 'height']);
  if (!viewport
    || !isBoundedNumber(viewport.width, 1, MAX_VIEWPORT_PX)
    || !isBoundedNumber(viewport.height, 1, MAX_VIEWPORT_PX)) {
    return { ok: false, reasons: ['viewport_invalid'] };
  }
  const safe = snapObject(inp.safeArea, ['top', 'right', 'bottom', 'left']);
  if (!safe
    || !isBoundedNumber(safe.top, 0, 512)
    || !isBoundedNumber(safe.right, 0, 512)
    || !isBoundedNumber(safe.bottom, 0, 512)
    || !isBoundedNumber(safe.left, 0, 512)) {
    return { ok: false, reasons: ['safe_area_invalid'] };
  }

  const x0 = safe.left;
  const y0 = safe.top;
  const x1 = viewport.width - safe.right;
  const y1 = viewport.height - safe.bottom;
  const safeWidth = x1 - x0;
  const safeHeight = y1 - y0;
  if (safeWidth <= 0 || safeHeight <= 0) return { ok: false, reasons: ['safe_area_empty'] };
  if (preset.orientation === 'portrait' && viewport.width > viewport.height) {
    reasons.push('orientation_mismatch');
  }
  if (preset.orientation === 'landscape' && viewport.width < viewport.height) {
    reasons.push('orientation_mismatch');
  }

  const { slotSize, gap, marginBottom } = preset.bottom;
  const rowWidth = BOTTOM_SLOT_COUNT * slotSize + (BOTTOM_SLOT_COUNT - 1) * gap;
  if (rowWidth > safeWidth) reasons.push('viewport_too_narrow');
  const wheelRadius = preset.wheel.ringRadius + preset.wheel.slotSize / 2;
  if (2 * wheelRadius + preset.wheel.marginRight > safeWidth) reasons.push('wheel_too_wide');
  const neededHeight = preset.topBar.height + 2 * wheelRadius
    + preset.wheel.gapAboveBottom + slotSize + marginBottom;
  if (neededHeight > safeHeight) reasons.push('viewport_too_short');
  if (reasons.length > 0) return { ok: false, reasons };

  // 상단 바 세그먼트 (safe-area 폭을 ratio대로 분할, 마지막이 잔여를 흡수해 합=폭)
  const segments = [];
  let segX = x0;
  preset.topBar.segments.forEach((seg, i) => {
    const isLast = i === preset.topBar.segments.length - 1;
    const w = isLast ? x1 - segX : safeWidth * seg.ratio;
    segments.push({ id: seg.id, rect: rect(segX, y0, w, preset.topBar.height) });
    segX += w;
  });
  const topBar = { rect: rect(x0, y0, safeWidth, preset.topBar.height), segments };

  // 하단 8슬롯: safe-area 안에서 가로 중앙 정렬
  const rowX = x0 + (safeWidth - rowWidth) / 2;
  const rowY = y1 - marginBottom - slotSize;
  const bottomSlots = preset.bottomIcons.map((icon, i) => ({
    index: i,
    icon,
    rect: rect(rowX + i * (slotSize + gap), rowY, slotSize, slotSize),
  }));

  // 우하단 원형 휠: 하단 행 위쪽에 분리 배치해 겹치지 않는다.
  const centerX = x1 - preset.wheel.marginRight - wheelRadius;
  const centerY = rowY - preset.wheel.gapAboveBottom - wheelRadius;
  const wheelSlot = preset.wheel.slotSize;
  const ringSlots = preset.wheelIcons.map((icon, i) => {
    const angleDeg = -90 + i * (360 / WHEEL_RING_SLOT_COUNT);
    const rad = (angleDeg * Math.PI) / 180;
    const cx = centerX + preset.wheel.ringRadius * Math.cos(rad);
    const cy = centerY + preset.wheel.ringRadius * Math.sin(rad);
    return {
      index: i,
      icon,
      angleDeg,
      rect: rect(cx - wheelSlot / 2, cy - wheelSlot / 2, wheelSlot, wheelSlot),
    };
  });
  const wheel = {
    center: { x: round2(centerX), y: round2(centerY) },
    radius: round2(wheelRadius),
    ringRadius: preset.wheel.ringRadius,
    centerSlot: {
      icon: preset.wheelCenterIcon,
      rect: rect(centerX - wheelSlot / 2, centerY - wheelSlot / 2, wheelSlot, wheelSlot),
    },
    ringSlots,
  };

  // 최종 자기검증: 모든 슬롯이 safe-area 안, 터치 크기 유지, 상호 무겹침.
  const allRects = [
    ...bottomSlots.map((s) => s.rect),
    wheel.centerSlot.rect,
    ...ringSlots.map((s) => s.rect),
  ];
  for (const r of allRects) {
    if (r.x < x0 - 0.01 || r.y < y0 - 0.01
      || r.x + r.width > x1 + 0.01 || r.y + r.height > y1 + 0.01) {
      reasons.push('slot_outside_safe_area');
      break;
    }
    if (r.width < MIN_TOUCH_PX || r.height < MIN_TOUCH_PX) {
      reasons.push('touch_target_too_small');
      break;
    }
  }
  for (let i = 0; i < allRects.length; i += 1) {
    for (let j = i + 1; j < allRects.length; j += 1) {
      if (rectsOverlap(allRects[i], allRects[j])) reasons.push('slots_overlap');
    }
  }
  if (rectsOverlap(topBar.rect, wheel.centerSlot.rect)) reasons.push('top_bar_overlap');
  if (reasons.length > 0) return { ok: false, reasons: [...new Set(reasons)] };

  return {
    ok: true,
    presetId: preset.id,
    viewport: { width: viewport.width, height: viewport.height },
    topBar,
    bottomSlots,
    wheel,
  };
}

// 직업별 아이콘 배치 계획: 하단 8 + 휠 링 6 아이콘 키를 등록 목록·중복·궁극기 위치로 검증한다.
export function planAssign(input) {
  const inp = snapObject(input, ['presetId', 'classId', 'bottomIcons', 'wheelIcons']);
  if (!inp) return { ok: false, reasons: ['input_invalid'] };
  const preset = getPreset(inp.presetId);
  if (!preset) return { ok: false, reasons: ['preset_unregistered'] };
  if (typeof inp.classId !== 'string' || !CLASS_SET.has(inp.classId)) {
    return { ok: false, reasons: ['class_unregistered'] };
  }
  const reasons = [];
  const bottomIcons = validateIconList(inp.bottomIcons, BOTTOM_SLOT_COUNT, reasons, 'bottom_icons');
  const wheelIcons = validateIconList(inp.wheelIcons, WHEEL_RING_SLOT_COUNT, reasons, 'wheel_icons');
  if (bottomIcons && bottomIcons[BOTTOM_SLOT_COUNT - 1] !== 'skill_ultimate') {
    reasons.push('ultimate_slot_invalid');
  }
  if (bottomIcons && bottomIcons.slice(0, BOTTOM_SLOT_COUNT - 1).includes('skill_ultimate')) {
    reasons.push('ultimate_slot_invalid');
  }
  if (wheelIcons && wheelIcons.includes('skill_ultimate')) {
    reasons.push('ultimate_in_wheel_ring');
  }
  // 하단과 휠 링 사이 중복 배치 금지(empty 제외, 궁극기는 하단 마지막+휠 중앙 고정이라 링에 없음)
  if (bottomIcons && wheelIcons) {
    const bottomSet = new Set(bottomIcons.filter((i) => i !== 'empty'));
    if (wheelIcons.some((i) => i !== 'empty' && bottomSet.has(i))) {
      reasons.push('icon_duplicated_across_zones');
    }
  }
  if (reasons.length > 0) return { ok: false, reasons: [...new Set(reasons)] };
  return {
    ok: true,
    presetId: preset.id,
    classId: inp.classId,
    bottomIcons: [...bottomIcons],
    wheelIcons: [...wheelIcons],
    wheelCenterIcon: preset.wheelCenterIcon,
  };
}
