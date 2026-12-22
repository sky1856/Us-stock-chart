// AAA3 QA: 반투명 3단 가방/캐릭터 정보창 레이아웃 규격 독립 검증
// 실행: node medieval-guild/qa/test_bag_3col_preset_v47.mjs
import {
  BAG_PRESETS, EQUIP_SLOTS, STAT_ROWS, INVENTORY_TABS, EQUIP_SLOT_COUNT,
  MIN_TOUCH_PX, PANEL_OPACITY_MIN, PANEL_OPACITY_MAX,
  validatePreset, validateCatalog, getPreset, listPresets, planLayout, planBagState,
} from '../src/rpg/bag_3col_preset_v47.js';

let pass = 0;
let fail = 0;
function check(name, cond) {
  if (cond) { pass += 1; } else { fail += 1; console.error(`FAIL: ${name}`); }
}
function clonePreset(i = 0) {
  return JSON.parse(JSON.stringify(BAG_PRESETS[i]));
}
const noSafe = { top: 0, right: 0, bottom: 0, left: 0 };
function overlaps(a, b) {
  return a.x < b.x + b.width && b.x < a.x + a.width
    && a.y < b.y + b.height && b.y < a.y + a.height;
}

// 카탈로그 기본
check('catalog ok', validateCatalog().ok);
check('preset count 3', BAG_PRESETS.length === 3);
check('listPresets 3', listPresets().length === 3);
check('equip slots 12', EQUIP_SLOTS.length === EQUIP_SLOT_COUNT && EQUIP_SLOT_COUNT === 12);
check('no cape active slot', !EQUIP_SLOTS.some((s) => s.id === 'cape'));
check('stat rows 8', STAT_ROWS.length === 8);
check('tabs 5', INVENTORY_TABS.length === 5);
check('getPreset hit', getPreset('aaa3_phone_landscape')?.mode === 'three_col');
check('getPreset constructor null', getPreset('constructor') === null);
check('getPreset numeric null', getPreset(123) === null);
check('catalog frozen', Object.isFrozen(BAG_PRESETS) && Object.isFrozen(BAG_PRESETS[0].ratios));
check('all panels translucent', BAG_PRESETS.every(
  (p) => p.panelOpacity >= PANEL_OPACITY_MIN && p.panelOpacity <= PANEL_OPACITY_MAX));
check('all viewers transparent', BAG_PRESETS.every((p) => p.viewer.backgroundAlpha === 0));

// 가로 3단 레이아웃 (safe-area 포함 실기기형)
const land = planLayout({
  presetId: 'aaa3_phone_landscape',
  viewport: { width: 844, height: 390 },
  safeArea: { top: 0, right: 47, bottom: 21, left: 47 },
});
check('landscape ok', land.ok === true);
check('landscape equip 12', land.equipSlots.length === 12);
check('landscape stats 8', land.statRows.length === 8);
check('landscape tabs 5', land.tabs.length === 5);
check('landscape inv cells 16', land.inventoryCells.length === 16);
check('landscape columns no overlap',
  !overlaps(land.columns.left, land.columns.center)
  && !overlaps(land.columns.center, land.columns.right)
  && !overlaps(land.columns.left, land.columns.right));
check('landscape viewer = center', land.viewer.rect.x === land.columns.center.x
  && land.viewer.backgroundAlpha === 0);
check('landscape slots touch>=44', land.equipSlots.every((s) => s.rect.width >= MIN_TOUCH_PX)
  && land.inventoryCells.every((c) => c.rect.width >= MIN_TOUCH_PX));
check('landscape inside safe', land.equipSlots.every((s) => s.rect.x >= 47
  && s.rect.y + s.rect.height <= 390 - 21 + 0.01)
  && land.inventoryCells.every((c) => c.rect.x + c.rect.width <= 844 - 47 + 0.01
    && c.rect.y + c.rect.height <= 390 - 21 + 0.01));
check('landscape equip in left col', land.equipSlots.every(
  (s) => s.rect.x + s.rect.width <= land.columns.left.x + land.columns.left.width + 0.01));
check('landscape inv in right col', land.inventoryCells.every(
  (c) => c.rect.x >= land.columns.right.x - 0.01));
let slotOverlap = false;
for (let i = 0; i < land.equipSlots.length; i += 1) {
  for (let j = i + 1; j < land.equipSlots.length; j += 1) {
    if (overlaps(land.equipSlots[i].rect, land.equipSlots[j].rect)) slotOverlap = true;
  }
}
check('landscape equip no overlap', !slotOverlap);

// 세로 오버레이: 뷰어 전체 배경 투명, 가운데 가시 구간 >=15%
const port = planLayout({
  presetId: 'aaa3_phone_portrait',
  viewport: { width: 390, height: 844 },
  safeArea: { top: 47, right: 0, bottom: 34, left: 0 },
});
check('portrait ok', port.ok === true);
check('portrait mode overlay', port.mode === 'overlay');
check('portrait viewer full safe width', port.viewer.rect.width === 390);
check('portrait center visible >=15%',
  port.viewer.centerVisible.width / 390 >= 0.15);
check('portrait panels translucent', port.panel.opacity < 1 && port.panel.opacity >= 0.4);
check('portrait equip 12 touch>=44', port.equipSlots.length === 12
  && port.equipSlots.every((s) => s.rect.width >= MIN_TOUCH_PX));
check('portrait inv cells 24', port.inventoryCells.length === 24);
check('portrait left/right no overlap', !overlaps(port.columns.left, port.columns.right));

// 태블릿
const tab = planLayout({
  presetId: 'aaa3_tablet',
  viewport: { width: 820, height: 1180 },
  safeArea: noSafe,
});
check('tablet ok', tab.ok === true);
check('tablet inv cells 24', tab.inventoryCells.length === 24);
check('tablet slot 56', tab.equipSlotSize === 56);

// planLayout 거부 반례
check('layout unknown preset', planLayout({
  presetId: 'constructor', viewport: { width: 844, height: 390 }, safeArea: noSafe,
}).ok === false);
check('layout orientation mismatch', planLayout({
  presetId: 'aaa3_phone_landscape', viewport: { width: 390, height: 844 }, safeArea: noSafe,
}).ok === false);
check('layout too small', planLayout({
  presetId: 'aaa3_phone_landscape', viewport: { width: 700, height: 320 }, safeArea: noSafe,
}).ok === false);
check('layout huge viewport', planLayout({
  presetId: 'aaa3_phone_landscape', viewport: { width: 1e250, height: 390 }, safeArea: noSafe,
}).ok === false);
check('layout numeric viewport', planLayout({
  presetId: 'aaa3_phone_landscape', viewport: { width: '844', height: 390 }, safeArea: noSafe,
}).ok === false);
check('layout extra key', planLayout({
  presetId: 'aaa3_phone_landscape', viewport: { width: 844, height: 390 },
  safeArea: noSafe, hack: 1,
}).ok === false);
check('layout null', planLayout(null).ok === false);
let getterCalls = 0;
const evilLayout = { viewport: { width: 844, height: 390 }, safeArea: noSafe };
Object.defineProperty(evilLayout, 'presetId', {
  enumerable: true,
  get() { getterCalls += 1; throw new Error('boom'); },
});
check('layout getter rejected', planLayout(evilLayout).ok === false);
check('layout getter not called', getterCalls === 0);

// validatePreset 반례
const opaque = clonePreset(); opaque.panelOpacity = 1;
check('opaque panel rejected', validatePreset(opaque).ok === false);
const faint = clonePreset(); faint.panelOpacity = 0.1;
check('too faint panel rejected', validatePreset(faint).ok === false);
const viewerOpaque = clonePreset(); viewerOpaque.viewer.backgroundAlpha = 0.5;
check('viewer alpha rejected', validatePreset(viewerOpaque).ok === false);
const ratioSum = clonePreset(); ratioSum.ratios.center = 0.2;
check('ratio sum rejected', validatePreset(ratioSum).ok === false);
const centerTiny = clonePreset(1); centerTiny.ratios = { left: 0.45, center: 0.1, right: 0.45 };
check('center too tiny rejected', validatePreset(centerTiny).ok === false);
const slots11 = clonePreset(); slots11.equipGrid = { cols: 11, rows: 1, slotSize: 48, gap: 6 };
check('equip not 12 rejected', validatePreset(slots11).ok === false);
const tinySlot = clonePreset(); tinySlot.equipGrid.slotSize = 40;
check('slot <44 rejected', validatePreset(tinySlot).ok === false);
const tinyCell = clonePreset(); tinyCell.inventoryGrid.cellSize = 30;
check('cell <44 rejected', validatePreset(tinyCell).ok === false);
const numericLabel = clonePreset(); numericLabel.label = '12345';
check('numeric label rejected', validatePreset(numericLabel).ok === false);
const hugeDesign = clonePreset(); hugeDesign.design.width = Number.MAX_VALUE;
check('huge design rejected', validatePreset(hugeDesign).ok === false);
const overflowInv = clonePreset(); overflowInv.inventoryGrid.cols = 8;
check('inventory overflow rejected', validatePreset(overflowInv).ok === false);
let presetGetterCalls = 0;
const evilPreset = clonePreset();
Object.defineProperty(evilPreset, 'panelOpacity', {
  enumerable: false,
  get() { presetGetterCalls += 1; throw new Error('boom'); },
});
check('preset getter rejected', validatePreset(evilPreset).ok === false);
check('preset getter not called', presetGetterCalls === 0);

// validateCatalog 반례: sparse / 중복
const sparse = [BAG_PRESETS[0], , BAG_PRESETS[1]]; // eslint-disable-line no-sparse-arrays
check('catalog sparse rejected', validateCatalog(sparse).ok === false);
check('catalog duplicate rejected',
  validateCatalog([BAG_PRESETS[0], BAG_PRESETS[0]]).ok === false);
check('catalog non-array rejected', validateCatalog('x').ok === false);

// planBagState
const bag = planBagState({
  equipped: { weapon: 'sword_001', helmet: 'helm_002', ring_left: 'ring_003' },
  inventoryCount: 12, inventoryCapacity: 40, activeTab: 'weapon', silver: 12345,
});
check('bag ok', bag.ok === true);
check('bag filled 3 empty 9', bag.filledSlots === 3 && bag.emptySlots === 9);
check('bag free 28', bag.inventoryFree === 28 && bag.inventoryFull === false);
check('bag equipped nulls filled', bag.equipped.chest === null && bag.equipped.weapon === 'sword_001');
const bagFull = planBagState({
  equipped: {}, inventoryCount: 40, inventoryCapacity: 40, activeTab: 'all', silver: 0,
});
check('bag full', bagFull.ok && bagFull.inventoryFull === true && bagFull.filledSlots === 0);
check('bag duplicate item rejected', planBagState({
  equipped: { weapon: 'same_1', offhand: 'same_1' },
  inventoryCount: 0, inventoryCapacity: 10, activeTab: 'all', silver: 0,
}).ok === false);
check('bag unregistered slot rejected', planBagState({
  equipped: { cape: 'cape_1' },
  inventoryCount: 0, inventoryCapacity: 10, activeTab: 'all', silver: 0,
}).ok === false);
check('bag constructor slot rejected', planBagState({
  equipped: { constructor: 'x_1' },
  inventoryCount: 0, inventoryCapacity: 10, activeTab: 'all', silver: 0,
}).ok === false);
check('bag numeric item rejected', planBagState({
  equipped: { weapon: 123 },
  inventoryCount: 0, inventoryCapacity: 10, activeTab: 'all', silver: 0,
}).ok === false);
check('bag overflow rejected', planBagState({
  equipped: {}, inventoryCount: 41, inventoryCapacity: 40, activeTab: 'all', silver: 0,
}).ok === false);
check('bag bad tab rejected', planBagState({
  equipped: {}, inventoryCount: 0, inventoryCapacity: 40, activeTab: 'constructor', silver: 0,
}).ok === false);
check('bag decimal silver rejected', planBagState({
  equipped: {}, inventoryCount: 0, inventoryCapacity: 40, activeTab: 'all', silver: 1.5,
}).ok === false);
check('bag huge silver rejected', planBagState({
  equipped: {}, inventoryCount: 0, inventoryCapacity: 40, activeTab: 'all', silver: 1e250,
}).ok === false);
let bagGetterCalls = 0;
const evilBag = { inventoryCount: 0, inventoryCapacity: 40, activeTab: 'all', silver: 0 };
Object.defineProperty(evilBag, 'equipped', {
  enumerable: true,
  get() { bagGetterCalls += 1; throw new Error('boom'); },
});
check('bag getter rejected', planBagState(evilBag).ok === false);
check('bag getter not called', bagGetterCalls === 0);
let itemGetterCalls = 0;
const evilEquipped = {};
Object.defineProperty(evilEquipped, 'weapon', {
  enumerable: true,
  get() { itemGetterCalls += 1; throw new Error('boom'); },
});
check('bag item getter rejected', planBagState({
  equipped: evilEquipped, inventoryCount: 0, inventoryCapacity: 40,
  activeTab: 'all', silver: 0,
}).ok === false);
check('bag item getter not called', itemGetterCalls === 0);

console.log(`AAA3 QA: ${pass} pass, ${fail} fail`);
if (fail > 0) process.exit(1);
