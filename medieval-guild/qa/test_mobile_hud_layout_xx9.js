// XX9 QA — node medieval-guild/qa/test_mobile_hud_layout_xx9.js
import {
  VERIFICATION_LEVELS, ORIENTATIONS, TOUCH_SPEC, FAN_SLOTS, ELEMENT_IDS,
  VIEWPORT_PRESETS, planLayout, validateLayout, validateCatalog,
  resolveTouch, getElement,
} from '../src/rpg/mobile_hud_layout_xx9.js';

let pass = 0, fail = 0;
function ok(cond, name) {
  if (cond) { pass++; } else { fail++; console.log('FAIL', name); }
}
function clone(o) { return JSON.parse(JSON.stringify(o)); }

ok(VERIFICATION_LEVELS.data.includes('layout'), 'verification levels');
ok(ORIENTATIONS.join() === 'portrait,landscape', 'orientations');
ok(TOUCH_SPEC.minTargetPx === 44 && TOUCH_SPEC.minGapPx === 8, 'touch spec');
ok(FAN_SLOTS.length === 4, 'fan slots 4');
ok(FAN_SLOTS.every((s, i) => i === 0 || s.angleDeg > FAN_SLOTS[i - 1].angleDeg), 'fan angles monotonic');
ok(new Set(ELEMENT_IDS).size === ELEMENT_IDS.length, 'element ids unique');

const catalog = validateCatalog();
ok(catalog.ok, `catalog ok ${catalog.errors.join(',')}`);
ok(catalog.layouts.length === VIEWPORT_PRESETS.length, 'catalog presets');
ok(catalog.layouts.some((l) => l.orientation === 'portrait'), 'catalog portrait');
ok(catalog.layouts.some((l) => l.orientation === 'landscape'), 'catalog landscape');

for (const preset of VIEWPORT_PRESETS) {
  const layout = planLayout({ width: preset.width, height: preset.height });
  ok(!!layout, `${preset.id} layout`);
  if (!layout) continue;
  ok(validateLayout(layout).ok, `${preset.id} validate`);
  ok(layout.elements.length === ELEMENT_IDS.length, `${preset.id} elements`);
  ok(layout.elements.every((e) => /[가-힣]/.test(e.labelKo) && !/[A-Za-z]/.test(e.labelKo)),
    `${preset.id} korean labels`);
  ok(layout.elements.filter((e) => e.interactive)
    .every((e) => e.rect.w >= 44 && e.rect.h >= 44), `${preset.id} touch >=44`);
  ok(layout.elements.every((e) => e.rect.x >= 0 && e.rect.y >= 0
    && e.rect.x + e.rect.w <= preset.width && e.rect.y + e.rect.h <= preset.height),
    `${preset.id} in viewport`);
  const joy = getElement(layout, 'joystick');
  const main = getElement(layout, 'main_attack');
  ok(joy.center.x < preset.width / 2 && joy.center.y > preset.height / 2, `${preset.id} joystick BL`);
  ok(main.center.x > preset.width / 2 && main.center.y > preset.height / 2, `${preset.id} main BR`);
  // 부채꼴 슬롯 중심 거리 = 반경
  for (const slot of FAN_SLOTS) {
    const el = getElement(layout, slot.id);
    const d = Math.hypot(el.center.x - main.center.x, el.center.y - main.center.y);
    ok(Math.abs(d - layout.fan.radiusPx) < 0.6, `${preset.id} fan radius ${slot.id}`);
  }
  // 터치 해소: 각 인터랙티브 중심은 자기 자신
  for (const e of layout.elements.filter((x) => x.interactive)) {
    const hit = resolveTouch(layout, { x: e.center.x, y: e.center.y });
    ok(hit && hit.id === e.id, `${preset.id} touch center ${e.id}`);
  }
}

const portrait = planLayout({ width: 390, height: 844 });
const landscape = planLayout({ width: 844, height: 390 });
ok(portrait.orientation === 'portrait' && landscape.orientation === 'landscape', 'orientation derive');
ok(!!planLayout({ width: 320, height: 568 }), 'narrow portrait 320');
ok(!!planLayout({ width: 768, height: 1024 }), 'tablet portrait');
ok(!!planLayout({ width: 844, height: 390, safeArea: { left: 47, right: 47, bottom: 21 } }),
  'landscape safe area');
ok(!!planLayout({ width: 390, height: 844, safeArea: { top: 47, bottom: 34 } }),
  'portrait safe area');
const safeLayout = planLayout({ width: 844, height: 390, safeArea: { left: 47, right: 47 } });
ok(getElement(safeLayout, 'joystick').rect.x >= 47, 'safe left respected');
ok(getElement(safeLayout, 'main_attack').rect.x + getElement(safeLayout, 'main_attack').rect.w <= 844 - 47,
  'safe right respected');

// 조이스틱 벡터/데드존
const joy = getElement(portrait, 'joystick');
const centerHit = resolveTouch(portrait, { x: joy.center.x, y: joy.center.y });
ok(centerHit.magnitude === 0 && centerHit.vector.x === 0, 'joystick deadzone center');
const rightHit = resolveTouch(portrait, { x: joy.center.x + joy.rect.w / 2, y: joy.center.y });
ok(rightHit.id === 'joystick' && rightHit.vector.x === 1 && rightHit.magnitude === 1, 'joystick full right');
const diagHit = resolveTouch(portrait, {
  x: joy.center.x + joy.rect.w / 2 * 0.6, y: joy.center.y - joy.rect.h / 2 * 0.8,
});
ok(diagHit.magnitude === 1 && diagHit.vector.y < 0, 'joystick diagonal clamp');
ok(resolveTouch(portrait, { x: 195, y: 422 }).id === null, 'empty area null id');
ok(getElement(portrait, 'constructor') === null, 'getElement prototype key');
ok(getElement(portrait, 'nope') === null, 'getElement unregistered');
ok(getElement(portrait, 42) === null, 'getElement numeric id');

// 오염 뷰포트 fail-closed
for (const [name, input] of [
  ['null', null], ['array', []], ['string width', { width: '390', height: 844 }],
  ['NaN', { width: NaN, height: 844 }], ['Infinity', { width: Infinity, height: 844 }],
  ['huge', { width: 1e250, height: 844 }], ['too small', { width: 200, height: 844 }],
  ['unknown key', { width: 390, height: 844, zoom: 2 }],
  ['safe huge', { width: 390, height: 844, safeArea: { left: 500 } }],
  ['safe negative', { width: 390, height: 844, safeArea: { top: -1 } }],
  ['safe eats screen', { width: 390, height: 844, safeArea: { left: 96, right: 96 } }],
  ['safe unknown', { width: 390, height: 844, safeArea: { middle: 10 } }],
]) ok(planLayout(input) === null, `planLayout rejects ${name}`);
let getterRan = false;
const evil = { height: 844 };
Object.defineProperty(evil, 'width', { get() { getterRan = true; throw new Error('x'); } });
ok(planLayout(evil) === null && !getterRan, 'throwing getter not run');

// 레이아웃 위조 거부
function mutated(fn) { const l = clone(portrait); fn(l); return validateLayout(l); }
ok(!mutated((l) => { l.orientation = 'constructor'; }).ok, 'orientation prototype key');
ok(!mutated((l) => { l.orientation = 'landscape'; }).ok, 'orientation mismatch');
ok(!mutated((l) => { l.elements.pop(); }).ok, 'missing element');
ok(!mutated((l) => { l.elements[1].id = l.elements[0].id; }).ok, 'duplicate id');
ok(!mutated((l) => { l.elements[0].labelKo = 'HP'; }).ok, 'latin label');
ok(!mutated((l) => { l.elements[0].labelKo = 42; }).ok, 'numeric label');
ok(!mutated((l) => { const e = l.elements.find((x) => x.id === 'dodge'); e.rect.w = 30; e.rect.h = 30; e.center.x = e.rect.x + 15; e.center.y = e.rect.y + 15; }).ok,
  'touch too small');
ok(!mutated((l) => { const e = l.elements.find((x) => x.id === 'dodge'); e.rect.x = -10; e.center.x = e.rect.x + e.rect.w / 2; }).ok,
  'out of viewport');
ok(!mutated((l) => {
  const a = l.elements.find((x) => x.id === 'skill_1');
  const b = l.elements.find((x) => x.id === 'skill_2');
  b.rect.x = a.rect.x; b.rect.y = a.rect.y; b.center = { ...a.center };
}).ok, 'interactive overlap');
ok(!mutated((l) => { l.joystick.deadzone = 1; }).ok, 'deadzone 1');
ok(!mutated((l) => { l.joystick.deadzone = NaN; }).ok, 'deadzone NaN');
ok(!mutated((l) => { l.fan.anglesDeg = [-180, -180, -120, -90]; }).ok, 'fan duplicate angle');
ok(!mutated((l) => { l.fan.radiusPx = 1e250; }).ok, 'fan huge radius');
ok(!mutated((l) => { delete l.elements[3]; }).ok, 'sparse elements');
ok(!mutated((l) => { l.extra = 1; }).ok, 'unknown layout key');
ok(!validateLayout(null).ok && !validateLayout([]).ok, 'validate null/array');
const evilLayout = clone(portrait);
Object.defineProperty(evilLayout, 'elements', { get() { getterRan = true; throw new Error('x'); } });
getterRan = false;
ok(!validateLayout(evilLayout).ok && !getterRan, 'layout getter not run');

// 터치 오염 입력
ok(resolveTouch(portrait, null) === null, 'touch null point');
ok(resolveTouch(portrait, { x: NaN, y: 10 }) === null, 'touch NaN');
ok(resolveTouch(portrait, { x: -1, y: 10 }) === null, 'touch outside');
ok(resolveTouch(portrait, { x: 1e250, y: 10 }) === null, 'touch huge');
ok(resolveTouch(null, { x: 10, y: 10 }) === null, 'touch null layout');
ok(resolveTouch(clone(portrait), { x: joy.center.x, y: joy.center.y }).id === 'joystick',
  'touch cloned layout ok');

console.log(`XX9 QA: ${pass} pass, ${fail} fail`);
if (fail) process.exit(1);
