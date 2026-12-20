// ZZ4 QA: 컴팩트 전투 HUD/스킬 휠 프리셋 독립 검증 (node qa_compact_hud_presets_zz4.mjs)
import {
  HUD_PRESETS, ICON_KEYS, BOTTOM_SLOT_COUNT, WHEEL_RING_SLOT_COUNT, MIN_TOUCH_PX,
  validatePreset, validateCatalog, getPreset, listPresets, planLayout, planAssign,
} from '../src/rpg/compact_hud_presets_zz4.js';

let pass = 0;
let fail = 0;
function check(name, cond) {
  if (cond) { pass += 1; } else { fail += 1; console.error(`FAIL: ${name}`); }
}
function clonePreset() {
  return JSON.parse(JSON.stringify(HUD_PRESETS[0]));
}
const noSafe = { top: 0, right: 0, bottom: 0, left: 0 };

// 카탈로그 기본
check('catalog ok', validateCatalog().ok);
check('preset count 3', HUD_PRESETS.length === 3);
check('listPresets 3', listPresets().length === 3);
check('icon keys registered', ICON_KEYS.includes('skill_ultimate') && ICON_KEYS.includes('potion_hp'));
check('getPreset hit', getPreset('zz4_compact_portrait')?.id === 'zz4_compact_portrait');
check('getPreset constructor null', getPreset('constructor') === null);
check('getPreset numeric null', getPreset(123) === null);
check('catalog frozen', Object.isFrozen(HUD_PRESETS) && Object.isFrozen(HUD_PRESETS[0].bottomIcons));

// 390x844 세로 레이아웃
const portrait = planLayout({
  presetId: 'zz4_compact_portrait',
  viewport: { width: 390, height: 844 },
  safeArea: { top: 47, right: 0, bottom: 34, left: 0 },
});
check('portrait layout ok', portrait.ok === true);
check('bottom 8 slots', portrait.bottomSlots.length === BOTTOM_SLOT_COUNT);
check('wheel ring 6 slots', portrait.wheel.ringSlots.length === WHEEL_RING_SLOT_COUNT);
check('wheel center ultimate', portrait.wheel.centerSlot.icon === 'skill_ultimate');
check('bottom last ultimate', portrait.bottomSlots[7].icon === 'skill_ultimate');
check('top segments 4', portrait.topBar.segments.length === 4);
const segWidthSum = portrait.topBar.segments.reduce((s, seg) => s + seg.rect.width, 0);
check('top segment width sum = safe width', Math.abs(segWidthSum - 390) < 0.05);
check('top bar below safe top', portrait.topBar.rect.y === 47);
const allRects = [
  ...portrait.bottomSlots.map((s) => s.rect),
  portrait.wheel.centerSlot.rect,
  ...portrait.wheel.ringSlots.map((s) => s.rect),
];
check('all slots touch >= 44', allRects.every((r) => r.width >= MIN_TOUCH_PX && r.height >= MIN_TOUCH_PX));
check('all slots inside safe area', allRects.every((r) => r.x >= 0 && r.y >= 47
  && r.x + r.width <= 390.01 && r.y + r.height <= 810.01));
let overlap = false;
for (let i = 0; i < allRects.length; i += 1) {
  for (let j = i + 1; j < allRects.length; j += 1) {
    const a = allRects[i]; const b = allRects[j];
    if (a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height) overlap = true;
  }
}
check('no slot overlap portrait', !overlap);
check('wheel right-bottom quadrant', portrait.wheel.center.x > 195 && portrait.wheel.center.y > 422);
check('wheel above bottom row', portrait.wheel.center.y + portrait.wheel.radius
  <= portrait.bottomSlots[0].rect.y + 0.01);
check('ring angles step 60', portrait.wheel.ringSlots.every((s, i) => s.angleDeg === -90 + i * 60));

// 가로/태블릿 레이아웃
const landscape = planLayout({
  presetId: 'zz4_compact_landscape',
  viewport: { width: 844, height: 390 },
  safeArea: { top: 0, right: 47, bottom: 21, left: 47 },
});
check('landscape layout ok', landscape.ok === true);
check('landscape slots inside safe', landscape.bottomSlots.every((s) => s.rect.x >= 47
  && s.rect.x + s.rect.width <= 797.01));
const tablet = planLayout({
  presetId: 'zz4_tablet', viewport: { width: 820, height: 1180 }, safeArea: noSafe,
});
check('tablet layout ok', tablet.ok === true);
check('tablet slot 56', tablet.bottomSlots[0].rect.width === 56);

// 뷰포트 반례: 좁음/짧음/방향 불일치/거대 수치
check('360 narrow rejected', planLayout({
  presetId: 'zz4_compact_portrait', viewport: { width: 360, height: 740 }, safeArea: noSafe,
}).ok === false);
check('short safe area rejected', planLayout({
  presetId: 'zz4_compact_portrait', viewport: { width: 390, height: 844 },
  safeArea: { top: 400, right: 0, bottom: 200, left: 0 },
}).ok === false);
check('orientation mismatch rejected', planLayout({
  presetId: 'zz4_compact_portrait', viewport: { width: 844, height: 390 }, safeArea: noSafe,
}).ok === false);
check('huge viewport rejected', planLayout({
  presetId: 'zz4_compact_portrait', viewport: { width: 1e250, height: 844 }, safeArea: noSafe,
}).ok === false);
check('MAX_VALUE viewport rejected', planLayout({
  presetId: 'zz4_compact_portrait', viewport: { width: Number.MAX_VALUE, height: 844 }, safeArea: noSafe,
}).ok === false);
check('NaN viewport rejected', planLayout({
  presetId: 'zz4_compact_portrait', viewport: { width: NaN, height: 844 }, safeArea: noSafe,
}).ok === false);
check('negative safe rejected', planLayout({
  presetId: 'zz4_compact_portrait', viewport: { width: 390, height: 844 },
  safeArea: { top: -1, right: 0, bottom: 0, left: 0 },
}).ok === false);
check('unregistered preset rejected', planLayout({
  presetId: 'zz4_nope', viewport: { width: 390, height: 844 }, safeArea: noSafe,
}).ok === false);
check('extra input key rejected', planLayout({
  presetId: 'zz4_compact_portrait', viewport: { width: 390, height: 844 }, safeArea: noSafe, hack: 1,
}).ok === false);

// 던지는 getter 미실행 (입력/뷰포트/프리셋)
let getterCalls = 0;
const evilInput = { viewport: { width: 390, height: 844 }, safeArea: noSafe };
Object.defineProperty(evilInput, 'presetId', {
  enumerable: true,
  get() { getterCalls += 1; throw new Error('boom'); },
});
check('getter input rejected', planLayout(evilInput).ok === false);
check('getter not called', getterCalls === 0);
const evilViewport = { height: 844 };
Object.defineProperty(evilViewport, 'width', {
  enumerable: false,
  get() { getterCalls += 1; throw new Error('boom'); },
});
check('non-enumerable getter rejected', planLayout({
  presetId: 'zz4_compact_portrait', viewport: evilViewport, safeArea: noSafe,
}).ok === false);
check('non-enumerable getter not called', getterCalls === 0);
const evilPreset = clonePreset();
Object.defineProperty(evilPreset, 'bottomIcons', {
  enumerable: true,
  get() { getterCalls += 1; throw new Error('boom'); },
});
check('getter preset rejected', validatePreset(evilPreset).ok === false);
check('preset getter not called', getterCalls === 0);

// 프리셋 반례
const smallTouch = clonePreset(); smallTouch.bottom.slotSize = 40;
check('slot <44 rejected', validatePreset(smallTouch).ok === false);
const overlapWheel = clonePreset(); overlapWheel.wheel.ringRadius = 40;
check('wheel overlap rejected', validatePreset(overlapWheel).ok === false);
const ratioOver = clonePreset(); ratioOver.topBar.segments[0].ratio = 0.9;
check('segment ratio over rejected', validatePreset(ratioOver).ok === false);
const ratioUnder = clonePreset(); ratioUnder.topBar.segments[0].ratio = 0.2;
check('segment ratio sum rejected', validatePreset(ratioUnder).ok === false);
const dupIcon = clonePreset(); dupIcon.bottomIcons[1] = 'skill_basic';
check('duplicate bottom icon rejected', validatePreset(dupIcon).ok === false);
const protoIcon = clonePreset(); protoIcon.wheelIcons[0] = 'constructor';
check('constructor icon rejected', validatePreset(protoIcon).ok === false);
const numericLabel = clonePreset(); numericLabel.label = '12345';
check('numeric label rejected', validatePreset(numericLabel).ok === false);
const englishLabel = clonePreset(); englishLabel.label = 'compact';
check('non-korean label rejected', validatePreset(englishLabel).ok === false);
const sparse = clonePreset(); sparse.bottomIcons = new Array(8);
check('sparse icons rejected', validatePreset(sparse).ok === false);
const wrongUltimate = clonePreset();
wrongUltimate.bottomIcons[7] = 'skill_7'; wrongUltimate.bottomIcons[6] = 'skill_ultimate';
check('ultimate wrong slot rejected', validatePreset(wrongUltimate).ok === false);
const wideRow = clonePreset(); wideRow.bottom.slotSize = 56;
check('bottom row too wide rejected', validatePreset(wideRow).ok === false);
const dupCatalog = [clonePreset(), clonePreset()];
check('duplicate preset id rejected', validateCatalog(dupCatalog).ok === false);
check('empty catalog rejected', validateCatalog([]).ok === false);
check('sparse catalog rejected', validateCatalog(new Array(3)).ok === false);

// planAssign
const assign = planAssign({
  presetId: 'zz4_compact_portrait',
  classId: 'ranger',
  bottomIcons: ['skill_basic', 'skill_2', 'skill_3', 'skill_4', 'skill_5', 'skill_6', 'empty', 'skill_ultimate'],
  wheelIcons: ['potion_hp', 'potion_mp', 'dash', 'guard', 'interact', 'map'],
});
check('assign ok', assign.ok === true && assign.wheelCenterIcon === 'skill_ultimate');
check('archer alias rejected', planAssign({
  presetId: 'zz4_compact_portrait', classId: 'archer',
  bottomIcons: assign.bottomIcons, wheelIcons: assign.wheelIcons,
}).ok === false);
check('paladin rejected', planAssign({
  presetId: 'zz4_compact_portrait', classId: 'paladin',
  bottomIcons: assign.bottomIcons, wheelIcons: assign.wheelIcons,
}).ok === false);
check('cross-zone duplicate rejected', planAssign({
  presetId: 'zz4_compact_portrait', classId: 'mage',
  bottomIcons: assign.bottomIcons,
  wheelIcons: ['skill_2', 'potion_mp', 'dash', 'guard', 'interact', 'map'],
}).ok === false);
check('ultimate in ring rejected', planAssign({
  presetId: 'zz4_compact_portrait', classId: 'mage',
  bottomIcons: assign.bottomIcons,
  wheelIcons: ['skill_ultimate', 'potion_mp', 'dash', 'guard', 'interact', 'map'],
}).ok === false);
check('assign sparse rejected', planAssign({
  presetId: 'zz4_compact_portrait', classId: 'mage',
  bottomIcons: new Array(8), wheelIcons: assign.wheelIcons,
}).ok === false);
let assignGetterCalls = 0;
const evilAssign = {
  presetId: 'zz4_compact_portrait', bottomIcons: assign.bottomIcons, wheelIcons: assign.wheelIcons,
};
Object.defineProperty(evilAssign, 'classId', {
  enumerable: true,
  get() { assignGetterCalls += 1; throw new Error('boom'); },
});
check('assign getter rejected', planAssign(evilAssign).ok === false);
check('assign getter not called', assignGetterCalls === 0);

console.log(`ZZ4 QA: ${pass} pass, ${fail} fail`);
if (fail > 0) process.exit(1);
