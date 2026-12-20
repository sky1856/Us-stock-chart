// AAA3: 반투명 3단 가방/캐릭터 정보창 레이아웃 규격 (독립 데이터·순수 로직 모듈)
// 배정: PR #1 댓글 7891532287 AAA3 — 좌 스탯/12슬롯 · 중 3D 뷰어 투명 · 우 인벤토리.
// 기존 파일 수정 0, DOM/Math.random 없음. 숫자는 테스트 가설이며 본편 통합·실기기 표시는 미검증.
// 오염 입력은 descriptor 스냅샷으로 fail-closed 처리한다(getter 미실행).
//
// 레이아웃 원칙:
// - 가로/태블릿: 진짜 3단(좌·중·우 열이 겹치지 않음).
// - 세로 폰: 3D 뷰어가 전체 배경(배경 alpha 0), 좌·우 반투명 패널이 그 위에 겹치고
//   가운데 캐릭터가 보이는 구간(centerVisible)을 최소 15% 남긴다.
// - 패널은 반투명(opacity 0.4~0.9) + 블러. 뷰어 배경은 반드시 투명(alpha 0)이라
//   뒤의 게임 화면/캐릭터가 비쳐 보인다. 패널을 불투명하게 만드는 프리셋은 거부한다.
// - 장비 슬롯·인벤토리 셀 터치 크기는 44px 미만 금지.

export const VERIFICATION_LEVELS = Object.freeze({
  module: 'module-qa-only',
  integration: 'unverified',
  device: 'unverified',
});

// 장비 12슬롯 등록 목록. cape는 제안 슬롯이라 현행 활성 슬롯에 넣지 않는다.
export const EQUIP_SLOTS = Object.freeze([
  Object.freeze({ id: 'weapon', label: '무기' }),
  Object.freeze({ id: 'offhand', label: '보조무기' }),
  Object.freeze({ id: 'helmet', label: '투구' }),
  Object.freeze({ id: 'shoulders', label: '견갑' }),
  Object.freeze({ id: 'chest', label: '갑옷' }),
  Object.freeze({ id: 'gloves', label: '장갑' }),
  Object.freeze({ id: 'belt', label: '허리띠' }),
  Object.freeze({ id: 'boots', label: '장화' }),
  Object.freeze({ id: 'amulet', label: '목걸이' }),
  Object.freeze({ id: 'ring_left', label: '왼반지' }),
  Object.freeze({ id: 'ring_right', label: '오른반지' }),
  Object.freeze({ id: 'charm', label: '부적' }),
]);
export const EQUIP_SLOT_COUNT = 12;
const EQUIP_SLOT_SET = new Set(EQUIP_SLOTS.map((s) => s.id));

// 좌측 스탯 행 등록 목록(표시 순서 고정).
export const STAT_ROWS = Object.freeze([
  Object.freeze({ id: 'attack', label: '공격력' }),
  Object.freeze({ id: 'defense', label: '방어력' }),
  Object.freeze({ id: 'hp', label: '체력' }),
  Object.freeze({ id: 'mp', label: '마나' }),
  Object.freeze({ id: 'crit_rate', label: '치명타율' }),
  Object.freeze({ id: 'crit_damage', label: '치명타피해' }),
  Object.freeze({ id: 'attack_speed', label: '공격속도' }),
  Object.freeze({ id: 'move_speed', label: '이동속도' }),
]);
const STAT_ROW_SET = new Set(STAT_ROWS.map((s) => s.id));

// 우측 인벤토리 탭 등록 목록.
export const INVENTORY_TABS = Object.freeze([
  Object.freeze({ id: 'all', label: '전체' }),
  Object.freeze({ id: 'weapon', label: '무기' }),
  Object.freeze({ id: 'armor', label: '방어구' }),
  Object.freeze({ id: 'consumable', label: '소모품' }),
  Object.freeze({ id: 'material', label: '재료' }),
]);
const INVENTORY_TAB_SET = new Set(INVENTORY_TABS.map((t) => t.id));

export const MIN_TOUCH_PX = 44;
export const PANEL_OPACITY_MIN = 0.4;
export const PANEL_OPACITY_MAX = 0.9;
export const CENTER_VISIBLE_MIN_RATIO = 0.15;
const MAX_VIEWPORT_PX = 10000;
const MAX_LABEL_CHARS = 20;
const MAX_INVENTORY_CAPACITY = 1000;
const MAX_SILVER = 1000000000;
const ID_PATTERN = /^[a-z][a-z0-9_]{1,63}$/;
const ITEM_ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9_:-]{0,127}$/;

function preset(p) {
  return Object.freeze({
    ...p,
    design: Object.freeze(p.design),
    ratios: Object.freeze(p.ratios),
    equipGrid: Object.freeze(p.equipGrid),
    inventoryGrid: Object.freeze(p.inventoryGrid),
    viewer: Object.freeze(p.viewer),
  });
}

// 프리셋: design은 기준 해상도(px). planLayout이 실제 뷰포트+safe-area로 환산한다.
// ratios는 좌/중/우 폭 비율(합 1). overlay에서는 중 비율이 캐릭터 가시 구간이다.
export const BAG_PRESETS = Object.freeze([
  preset({
    id: 'aaa3_phone_landscape',
    label: '폰 가로 3단',
    orientation: 'landscape',
    mode: 'three_col',
    design: { width: 844, height: 390 },
    ratios: { left: 0.3, center: 0.38, right: 0.32 },
    panelOpacity: 0.72,
    panelBlurPx: 12,
    padding: 10,
    gap: 8,
    headerHeight: 32,
    statColumns: 2,
    statRowHeight: 20,
    equipGrid: { cols: 4, rows: 3, slotSize: 48, gap: 6 },
    inventoryGrid: { cols: 4, rows: 4, cellSize: 52, gap: 6 },
    tabHeight: 32,
    viewer: { backgroundAlpha: 0, dragRotate: true, pinchZoom: true, minZoom: 0.8, maxZoom: 1.6 },
  }),
  preset({
    id: 'aaa3_phone_portrait',
    label: '폰 세로 오버레이',
    orientation: 'portrait',
    mode: 'overlay',
    design: { width: 390, height: 844 },
    ratios: { left: 0.4, center: 0.2, right: 0.4 },
    panelOpacity: 0.68,
    panelBlurPx: 14,
    padding: 8,
    gap: 6,
    headerHeight: 36,
    statColumns: 1,
    statRowHeight: 22,
    equipGrid: { cols: 2, rows: 6, slotSize: 48, gap: 6 },
    inventoryGrid: { cols: 3, rows: 8, cellSize: 44, gap: 4 },
    tabHeight: 36,
    viewer: { backgroundAlpha: 0, dragRotate: true, pinchZoom: true, minZoom: 0.8, maxZoom: 1.6 },
  }),
  preset({
    id: 'aaa3_tablet',
    label: '태블릿 3단',
    orientation: 'portrait',
    mode: 'three_col',
    design: { width: 820, height: 1180 },
    ratios: { left: 0.3, center: 0.38, right: 0.32 },
    panelOpacity: 0.75,
    panelBlurPx: 16,
    padding: 14,
    gap: 10,
    headerHeight: 40,
    statColumns: 2,
    statRowHeight: 24,
    equipGrid: { cols: 3, rows: 4, slotSize: 56, gap: 8 },
    inventoryGrid: { cols: 4, rows: 6, cellSize: 52, gap: 8 },
    tabHeight: 40,
    viewer: { backgroundAlpha: 0, dragRotate: true, pinchZoom: true, minZoom: 0.7, maxZoom: 1.8 },
  }),
]);

// ---- descriptor 스냅샷 (getter 미실행, 비열거 접근자·미등록 키 거부) ----
function snapObject(value, allowedKeys, requiredKeys = allowedKeys) {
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
  for (const key of requiredKeys) {
    if (!(key in out)) return null;
  }
  return out;
}

function isFiniteNumber(v) {
  return typeof v === 'number' && Number.isFinite(v);
}
function isIntIn(v, min, max) {
  return Number.isInteger(v) && v >= min && v <= max;
}
function isKoreanLabel(v) {
  return typeof v === 'string' && v.length >= 1 && v.length <= MAX_LABEL_CHARS
    && /[가-힣]/.test(v) && !/^\d+$/.test(v);
}

const PRESET_KEYS = [
  'id', 'label', 'orientation', 'mode', 'design', 'ratios', 'panelOpacity',
  'panelBlurPx', 'padding', 'gap', 'headerHeight', 'statColumns', 'statRowHeight',
  'equipGrid', 'inventoryGrid', 'tabHeight', 'viewer',
];

function gridWidth(grid, sizeKey) {
  return grid.cols * grid[sizeKey] + (grid.cols - 1) * grid.gap;
}
function gridHeight(grid, sizeKey) {
  return grid.rows * grid[sizeKey] + (grid.rows - 1) * grid.gap;
}

// 프리셋 1건 검증. 오염 입력·규격 위반은 {ok:false, errors:[...]} fail-closed.
export function validatePreset(input) {
  const errors = [];
  const p = snapObject(input, PRESET_KEYS);
  if (!p) return { ok: false, errors: ['preset-shape'] };

  if (typeof p.id !== 'string' || !ID_PATTERN.test(p.id)) errors.push('id');
  if (!isKoreanLabel(p.label)) errors.push('label');
  if (p.orientation !== 'portrait' && p.orientation !== 'landscape') errors.push('orientation');
  if (p.mode !== 'three_col' && p.mode !== 'overlay') errors.push('mode');

  const design = snapObject(p.design, ['width', 'height']);
  if (!design || !isIntIn(design.width, 200, MAX_VIEWPORT_PX)
    || !isIntIn(design.height, 200, MAX_VIEWPORT_PX)) {
    errors.push('design');
  } else if (p.orientation === 'landscape' && design.width <= design.height) {
    errors.push('design-orientation');
  } else if (p.orientation === 'portrait' && design.height <= design.width) {
    errors.push('design-orientation');
  }

  const ratios = snapObject(p.ratios, ['left', 'center', 'right']);
  if (!ratios || ![ratios.left, ratios.center, ratios.right].every(isFiniteNumber)) {
    errors.push('ratios');
  } else {
    const sum = ratios.left + ratios.center + ratios.right;
    if (Math.abs(sum - 1) > 0.001) errors.push('ratios-sum');
    if (ratios.left < 0.15 || ratios.left > 0.45) errors.push('ratio-left');
    if (ratios.right < 0.15 || ratios.right > 0.45) errors.push('ratio-right');
    if (ratios.center < CENTER_VISIBLE_MIN_RATIO || ratios.center > 0.6) errors.push('ratio-center');
  }

  if (!isFiniteNumber(p.panelOpacity)
    || p.panelOpacity < PANEL_OPACITY_MIN || p.panelOpacity > PANEL_OPACITY_MAX) {
    errors.push('panel-opacity'); // 불투명/너무 투명한 패널 거부
  }
  if (!isIntIn(p.panelBlurPx, 0, 32)) errors.push('panel-blur');
  if (!isIntIn(p.padding, 0, 32)) errors.push('padding');
  if (!isIntIn(p.gap, 0, 32)) errors.push('gap');
  if (!isIntIn(p.headerHeight, 24, 64)) errors.push('header-height');
  if (!isIntIn(p.tabHeight, 24, 64)) errors.push('tab-height');
  if (p.statColumns !== 1 && p.statColumns !== 2) errors.push('stat-columns');
  if (!isIntIn(p.statRowHeight, 16, 40)) errors.push('stat-row-height');

  const equip = snapObject(p.equipGrid, ['cols', 'rows', 'slotSize', 'gap']);
  if (!equip || !isIntIn(equip.cols, 1, 6) || !isIntIn(equip.rows, 1, 12)
    || !isIntIn(equip.slotSize, MIN_TOUCH_PX, 96) || !isIntIn(equip.gap, 0, 24)) {
    errors.push('equip-grid');
  } else if (equip.cols * equip.rows !== EQUIP_SLOT_COUNT) {
    errors.push('equip-slot-count'); // 정확히 12슬롯
  }

  const inv = snapObject(p.inventoryGrid, ['cols', 'rows', 'cellSize', 'gap']);
  if (!inv || !isIntIn(inv.cols, 2, 8) || !isIntIn(inv.rows, 2, 12)
    || !isIntIn(inv.cellSize, MIN_TOUCH_PX, 96) || !isIntIn(inv.gap, 0, 24)) {
    errors.push('inventory-grid');
  }

  const viewer = snapObject(p.viewer, ['backgroundAlpha', 'dragRotate', 'pinchZoom', 'minZoom', 'maxZoom']);
  if (!viewer || viewer.backgroundAlpha !== 0
    || typeof viewer.dragRotate !== 'boolean' || typeof viewer.pinchZoom !== 'boolean'
    || !isFiniteNumber(viewer.minZoom) || !isFiniteNumber(viewer.maxZoom)
    || viewer.minZoom < 0.5 || viewer.maxZoom > 2.5 || viewer.minZoom >= viewer.maxZoom) {
    errors.push('viewer'); // 뷰어 배경은 투명(alpha 0) 고정
  }

  // 기준 해상도에서 좌·우 열 안에 콘텐츠가 실제로 들어가는지 대조한다.
  if (errors.length === 0) {
    const leftW = design.width * ratios.left;
    const rightW = design.width * ratios.right;
    const innerH = design.height - p.padding * 2;
    const statRows = Math.ceil(STAT_ROWS.length / p.statColumns);
    const leftContentH = p.headerHeight + p.gap + statRows * p.statRowHeight
      + p.gap + gridHeight(equip, 'slotSize');
    const rightContentH = p.headerHeight + p.gap + p.tabHeight + p.gap
      + gridHeight(inv, 'cellSize');
    if (gridWidth(equip, 'slotSize') > leftW - p.padding * 2) errors.push('equip-overflow-width');
    if (leftContentH > innerH) errors.push('left-overflow-height');
    if (gridWidth(inv, 'cellSize') > rightW - p.padding * 2) errors.push('inventory-overflow-width');
    if (rightContentH > innerH) errors.push('right-overflow-height');
  }

  return { ok: errors.length === 0, errors };
}

export function validateCatalog(presets = BAG_PRESETS) {
  if (!Array.isArray(presets)) return { ok: false, errors: ['catalog-shape'] };
  const descs = Object.getOwnPropertyDescriptors(presets);
  const len = descs.length && 'value' in descs.length ? descs.length.value : null;
  if (!Number.isInteger(len) || len < 1 || len > 16) return { ok: false, errors: ['catalog-length'] };
  const errors = [];
  const seen = new Set();
  for (let i = 0; i < len; i += 1) {
    const desc = descs[String(i)];
    if (!desc || !('value' in desc)) { errors.push(`sparse-${i}`); continue; }
    const v = validatePreset(desc.value);
    if (!v.ok) errors.push(`preset-${i}:${v.errors.join(',')}`);
    const id = desc.value && typeof desc.value === 'object'
      ? Object.getOwnPropertyDescriptor(desc.value, 'id')?.value : null;
    if (typeof id === 'string') {
      if (seen.has(id)) errors.push(`duplicate-${id}`);
      seen.add(id);
    }
  }
  return { ok: errors.length === 0, errors };
}

export function getPreset(id) {
  if (typeof id !== 'string' || !ID_PATTERN.test(id)) return null;
  return BAG_PRESETS.find((p) => p.id === id) ?? null;
}

export function listPresets() {
  return BAG_PRESETS.map((p) => ({
    id: p.id, label: p.label, orientation: p.orientation, mode: p.mode,
  }));
}

function rect(x, y, width, height) {
  return { x, y, width, height };
}
function round2(v) {
  return Math.round(v * 100) / 100;
}

// 실제 뷰포트+safe-area 기준 레이아웃 계획. 기준 해상도보다 작은 뷰포트,
// 방향 불일치, 콘텐츠 넘침은 fail-closed(ok:false)로 거부한다(축소로 터치 크기 깨지 않음).
export function planLayout(input) {
  const snap = snapObject(input, ['presetId', 'viewport', 'safeArea']);
  if (!snap) return { ok: false, errors: ['input-shape'] };
  const preset = getPreset(snap.presetId);
  if (!preset) return { ok: false, errors: ['preset-unknown'] };

  const viewport = snapObject(snap.viewport, ['width', 'height']);
  const safe = snapObject(snap.safeArea, ['top', 'right', 'bottom', 'left']);
  if (!viewport || !isIntIn(viewport.width, 200, MAX_VIEWPORT_PX)
    || !isIntIn(viewport.height, 200, MAX_VIEWPORT_PX)) {
    return { ok: false, errors: ['viewport'] };
  }
  if (!safe || ![safe.top, safe.right, safe.bottom, safe.left]
    .every((v) => isIntIn(v, 0, 200))) {
    return { ok: false, errors: ['safe-area'] };
  }
  const orientation = viewport.width > viewport.height ? 'landscape' : 'portrait';
  if (orientation !== preset.orientation) return { ok: false, errors: ['orientation-mismatch'] };
  if (viewport.width < preset.design.width || viewport.height < preset.design.height) {
    return { ok: false, errors: ['viewport-too-small'] };
  }

  const x0 = safe.left;
  const y0 = safe.top;
  const safeW = viewport.width - safe.left - safe.right;
  const safeH = viewport.height - safe.top - safe.bottom;
  if (safeW < 300 || safeH < 300) return { ok: false, errors: ['safe-area-too-large'] };

  const leftW = safeW * preset.ratios.left;
  const centerW = safeW * preset.ratios.center;
  const rightW = safeW - leftW - centerW;
  const left = rect(x0, y0, round2(leftW), safeH);
  const center = rect(round2(x0 + leftW), y0, round2(centerW), safeH);
  const right = rect(round2(x0 + leftW + centerW), y0, round2(rightW), safeH);

  // 뷰어: three_col은 가운데 열, overlay는 전체 배경(투명) + 가운데 가시 구간.
  const viewerRect = preset.mode === 'overlay' ? rect(x0, y0, safeW, safeH) : center;

  // 좌측: 헤더 → 스탯 행 → 장비 12슬롯 그리드(열 중앙 정렬).
  const statRowCount = Math.ceil(STAT_ROWS.length / preset.statColumns);
  const statsY = y0 + preset.padding + preset.headerHeight + preset.gap;
  const statRows = STAT_ROWS.map((row, i) => {
    const col = i % preset.statColumns;
    const r = Math.floor(i / preset.statColumns);
    const colW = (leftW - preset.padding * 2) / preset.statColumns;
    return {
      id: row.id,
      label: row.label,
      rect: rect(
        round2(x0 + preset.padding + col * colW),
        statsY + r * preset.statRowHeight,
        round2(colW),
        preset.statRowHeight,
      ),
    };
  });
  const equipY = statsY + statRowCount * preset.statRowHeight + preset.gap;
  // safe-area로 열이 좁아지면 슬롯을 줄이되 터치 최소 44px 아래로는 내리지 않는다.
  const equipSlotSize = Math.min(
    preset.equipGrid.slotSize,
    Math.floor((leftW - preset.padding * 2 - (preset.equipGrid.cols - 1) * preset.equipGrid.gap)
      / preset.equipGrid.cols),
  );
  if (equipSlotSize < MIN_TOUCH_PX) return { ok: false, errors: ['equip-too-narrow'] };
  const equipGridW = preset.equipGrid.cols * equipSlotSize
    + (preset.equipGrid.cols - 1) * preset.equipGrid.gap;
  const equipX = x0 + (leftW - equipGridW) / 2;
  const equipSlots = EQUIP_SLOTS.map((slot, i) => {
    const col = i % preset.equipGrid.cols;
    const r = Math.floor(i / preset.equipGrid.cols);
    return {
      id: slot.id,
      label: slot.label,
      rect: rect(
        round2(equipX + col * (equipSlotSize + preset.equipGrid.gap)),
        equipY + r * (equipSlotSize + preset.equipGrid.gap),
        equipSlotSize,
        equipSlotSize,
      ),
    };
  });

  // 우측: 헤더 → 탭 → 인벤토리 그리드(열 중앙 정렬).
  const tabsY = y0 + preset.padding + preset.headerHeight + preset.gap;
  const tabW = (rightW - preset.padding * 2) / INVENTORY_TABS.length;
  const tabs = INVENTORY_TABS.map((tab, i) => ({
    id: tab.id,
    label: tab.label,
    rect: rect(
      round2(right.x + preset.padding + i * tabW),
      tabsY,
      round2(tabW),
      preset.tabHeight,
    ),
  }));
  const invY = tabsY + preset.tabHeight + preset.gap;
  const invCellSize = Math.min(
    preset.inventoryGrid.cellSize,
    Math.floor((rightW - preset.padding * 2 - (preset.inventoryGrid.cols - 1) * preset.inventoryGrid.gap)
      / preset.inventoryGrid.cols),
  );
  if (invCellSize < MIN_TOUCH_PX) return { ok: false, errors: ['inventory-too-narrow'] };
  const invGridW = preset.inventoryGrid.cols * invCellSize
    + (preset.inventoryGrid.cols - 1) * preset.inventoryGrid.gap;
  const invX = right.x + (rightW - invGridW) / 2;
  const inventoryCells = [];
  for (let r = 0; r < preset.inventoryGrid.rows; r += 1) {
    for (let c = 0; c < preset.inventoryGrid.cols; c += 1) {
      inventoryCells.push({
        index: r * preset.inventoryGrid.cols + c,
        rect: rect(
          round2(invX + c * (invCellSize + preset.inventoryGrid.gap)),
          invY + r * (invCellSize + preset.inventoryGrid.gap),
          invCellSize,
          invCellSize,
        ),
      });
    }
  }

  const bottomLimit = y0 + safeH - preset.padding;
  const equipBottom = equipY + preset.equipGrid.rows * equipSlotSize
    + (preset.equipGrid.rows - 1) * preset.equipGrid.gap;
  const invBottom = invY + preset.inventoryGrid.rows * invCellSize
    + (preset.inventoryGrid.rows - 1) * preset.inventoryGrid.gap;
  if (equipBottom > bottomLimit || invBottom > bottomLimit) {
    return { ok: false, errors: ['content-overflow'] };
  }
  if (equipX < x0 + preset.padding - 0.01 || invX < right.x + preset.padding - 0.01) {
    return { ok: false, errors: ['content-overflow-width'] };
  }

  return {
    ok: true,
    presetId: preset.id,
    mode: preset.mode,
    panel: {
      opacity: preset.panelOpacity,
      blurPx: preset.panelBlurPx,
      rect: rect(x0, y0, safeW, safeH),
    },
    columns: { left, center, right },
    viewer: {
      rect: viewerRect,
      centerVisible: center,
      backgroundAlpha: preset.viewer.backgroundAlpha,
      dragRotate: preset.viewer.dragRotate,
      pinchZoom: preset.viewer.pinchZoom,
      minZoom: preset.viewer.minZoom,
      maxZoom: preset.viewer.maxZoom,
    },
    statRows,
    equipSlots,
    tabs,
    inventoryCells,
    inventoryVisibleCells: inventoryCells.length,
    equipSlotSize,
    inventoryCellSize: invCellSize,
  };
}

// 가방 상태 계획: 장착 12슬롯 대조(미등록 슬롯·중복 아이템 거부),
// 인벤토리 용량/탭/은화 검증. 실제 장착·저장은 본편 통합 단계 조건이다.
export function planBagState(input) {
  const snap = snapObject(
    input,
    ['equipped', 'inventoryCount', 'inventoryCapacity', 'activeTab', 'silver'],
  );
  if (!snap) return { ok: false, errors: ['input-shape'] };
  const errors = [];

  const equippedSnap = snapObject(
    snap.equipped,
    EQUIP_SLOTS.map((s) => s.id),
    [],
  );
  const equipped = {};
  const seenItems = new Set();
  let filled = 0;
  if (!equippedSnap) {
    errors.push('equipped-shape');
  } else {
    for (const slot of EQUIP_SLOTS) {
      const itemId = slot.id in equippedSnap ? equippedSnap[slot.id] : null;
      if (itemId === null) {
        equipped[slot.id] = null;
        continue;
      }
      if (typeof itemId !== 'string' || !ITEM_ID_PATTERN.test(itemId)) {
        errors.push(`equipped-item-${slot.id}`);
        equipped[slot.id] = null;
        continue;
      }
      if (seenItems.has(itemId)) errors.push(`equipped-duplicate-${itemId}`);
      seenItems.add(itemId);
      equipped[slot.id] = itemId;
      filled += 1;
    }
  }

  if (!isIntIn(snap.inventoryCapacity, 1, MAX_INVENTORY_CAPACITY)) errors.push('capacity');
  if (!isIntIn(snap.inventoryCount, 0, MAX_INVENTORY_CAPACITY)) errors.push('count');
  if (errors.length === 0 && snap.inventoryCount > snap.inventoryCapacity) {
    errors.push('inventory-overflow');
  }
  if (typeof snap.activeTab !== 'string' || !INVENTORY_TAB_SET.has(snap.activeTab)) {
    errors.push('active-tab');
  }
  if (!isIntIn(snap.silver, 0, MAX_SILVER)) errors.push('silver');

  if (errors.length > 0) return { ok: false, errors };
  return {
    ok: true,
    equipped,
    filledSlots: filled,
    emptySlots: EQUIP_SLOT_COUNT - filled,
    inventoryCount: snap.inventoryCount,
    inventoryCapacity: snap.inventoryCapacity,
    inventoryFree: snap.inventoryCapacity - snap.inventoryCount,
    inventoryFull: snap.inventoryCount === snap.inventoryCapacity,
    activeTab: snap.activeTab,
    silver: snap.silver,
    statRowIds: STAT_ROWS.map((r) => r.id).filter((id) => STAT_ROW_SET.has(id)),
    equipSlotIds: EQUIP_SLOTS.map((s) => s.id).filter((id) => EQUIP_SLOT_SET.has(id)),
  };
}
