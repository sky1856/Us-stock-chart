// test_act1_accessibility_hud_v48.js — HHH9 QA (로컬 node 실행)
import {
  ACCESSIBILITY_PRESETS, HUD_ELEMENTS, TOUCH_MIN_PX, contrastRatio, factionOutline,
  getPreset, listPresets, planLayout, rarityStyle, resolveSettings,
  validateCatalog, validatePreset,
} from '../src/rpg/act1_accessibility_hud_v48.js';

let pass = 0, fail = 0;
const ok = (cond, name) => { if (cond) pass++; else { fail++; console.log('FAIL', name); } };
const eq = (a, b, name) => ok(JSON.stringify(a) === JSON.stringify(b), name);

ok(validateCatalog().ok, 'catalog ok');
eq(validateCatalog().count, 10, 'preset count 10');
eq(listPresets().length, 10, 'list 10');
ok(getPreset('one_hand_right')?.handedness === 'one_hand_right', 'get one_hand_right');
ok(getPreset('constructor') === null, 'prototype key preset null');
ok(getPreset('nope') === null, 'unknown preset null');
ok(HUD_ELEMENTS.length === 12, 'elements 12');

ok(Math.abs(contrastRatio('#ffffff', '#000000') - 21) < 0.01, 'contrast 21');
ok(contrastRatio('#777777', '#888888') < 2, 'contrast low');
ok(contrastRatio('red', '#000000') === null, 'contrast invalid null');
ok(contrastRatio('#fff', '#000000') === null, 'contrast short hex null');

const base = { ...getPreset('default') };
ok(!validatePreset({ ...base, touchScale: 0.8 }).ok, 'touchScale<1 거부');
ok(!validatePreset({ ...base, textScale: 3 }).ok, 'textScale 과대 거부');
ok(!validatePreset({ ...base, textScale: 1e250 }).ok, '거대 수치 거부');
ok(!validatePreset({ ...base, textScale: Number.MAX_VALUE }).ok, 'MAX_VALUE 거부');
ok(!validatePreset({ ...base, handedness: 'one_hand_right', touchScale: 1 }).ok, '한손 터치확대 없음 거부');
ok(!validatePreset({ ...base, textColor: '#333333', panelColor: '#222222' }).ok, '대비 부족 거부');
ok(!validatePreset({ ...base, label: 'Default' }).ok, '영어 라벨 거부');
ok(!validatePreset({ ...base, colorVision: 'achroma' }).ok, '미등록 색각 거부');
ok(!validatePreset(null).ok, 'null 거부');
ok(!validatePreset([base]).ok, '배열 거부');

let getterCalls = 0;
const evil = { ...base };
Object.defineProperty(evil, 'textScale', { enumerable: true, get() { getterCalls++; throw new Error('boom'); } });
ok(!validatePreset(evil).ok && getterCalls === 0, '던지는 getter 미실행');
const evil2 = { ...base };
Object.defineProperty(evil2, 'hidden', { enumerable: false, get() { getterCalls++; throw new Error('boom'); } });
ok(!validatePreset(evil2).ok && getterCalls === 0, '비열거 getter 미실행');

const sparse = [...ACCESSIBILITY_PRESETS]; delete sparse[2];
ok(!validateCatalog(sparse).ok, 'sparse 카탈로그 거부');
ok(!validateCatalog([...ACCESSIBILITY_PRESETS, ACCESSIBILITY_PRESETS[0]]).ok, '중복 id 거부');
ok(!validateCatalog(ACCESSIBILITY_PRESETS.slice(1)).ok, '누락 프리셋 거부');
ok(!validateCatalog([]).ok, '빈 카탈로그 거부');

const custom = resolveSettings({ handedness: 'one_hand_left', textScale: 1.4, colorVision: 'tritanopia' });
ok(custom.ok && custom.preset.touchScale >= 1.15, '합성 한손 터치확대');
ok(resolveSettings({}).ok, '합성 기본값');
ok(!resolveSettings({ handedness: 'left' }).ok, '합성 미등록 손 거부');
ok(!resolveSettings({ textScale: Infinity }).ok, '합성 무한대 거부');
ok(!resolveSettings({ colorVision: '__proto__' }).ok, '합성 프로토타입 거부');

for (const vision of ['normal', 'deuteranopia', 'protanopia', 'tritanopia', 'monochrome']) {
  const styles = ['common', 'rare', 'epic', 'legendary'].map((r) => rarityStyle(vision, r));
  ok(new Set(styles.map((s) => s.shape)).size === 4, `${vision} 등급 모양 4종`);
  ok(new Set(styles.map((s) => s.pattern)).size === 4, `${vision} 등급 무늬 4종`);
  ok(styles.every((s) => /[가-힣]/.test(s.label)), `${vision} 등급 한글 라벨`);
}
ok(rarityStyle('deuteranopia', 'mythic') === null, '미등록 등급 null');
ok(factionOutline('deuteranopia', 'enemy').line === 'dashed', '적 점선 외곽선');
ok(factionOutline('deuteranopia', 'friendly').line === 'solid', '아군 실선 외곽선');
ok(factionOutline('normal', 'enemy').color !== factionOutline('deuteranopia', 'enemy').color, '색약 팔레트 다름');
ok(factionOutline('normal', 'constructor') === null, '진영 프로토타입 null');

for (const [w, h] of [[390, 844], [360, 740], [820, 1180]]) {
  for (const id of ['default', 'one_hand_right', 'one_hand_left', 'large_text', 'extra_large_text', 'one_hand_large_colorblind']) {
    const plan = planLayout({ presetId: id, widthPx: w, heightPx: h });
    ok(plan.ok, `layout ${id} ${w}x${h} (${plan.reason ?? ''})`);
    if (plan.ok) {
      ok(plan.elements.length === 12, `layout ${id} 요소 12`);
      ok(plan.elements.filter((e) => e.interactive).every((e) => e.sizePx >= TOUCH_MIN_PX), `layout ${id} 터치 44+`);
    }
  }
}
ok(!planLayout({ presetId: 'default', widthPx: 844, heightPx: 390 }).ok, '짧은 화면 fail-closed');
ok(!planLayout({ presetId: 'default', widthPx: 300, heightPx: 844 }).ok, '좁은 화면 fail-closed');
ok(!planLayout({ presetId: 'default', widthPx: 1e250, heightPx: 844 }).ok, '거대 뷰포트 거부');
ok(!planLayout({ presetId: 'nope', widthPx: 390, heightPx: 844 }).ok, '미등록 프리셋 거부');
ok(!planLayout(null).ok, 'null 레이아웃 거부');

const right = planLayout({ presetId: 'one_hand_right', widthPx: 390, heightPx: 844 });
const left = planLayout({ presetId: 'one_hand_left', widthPx: 390, heightPx: 844 });
ok(right.ok && left.ok, '한손 양쪽 레이아웃');
for (const el of right.elements) {
  const mirror = left.elements.find((e) => e.id === el.id);
  ok(mirror && mirror.x === 390 - el.x - el.sizePx && mirror.y === el.y, `거울상 ${el.id}`);
}
ok(right.elements.filter((e) => e.zone === 'thumb').every((e) => e.x + e.sizePx > 390 / 2), '오른손 thumb 우측');
ok(left.elements.filter((e) => e.zone === 'thumb').every((e) => e.x < 390 / 2), '왼손 thumb 좌측');

const fonts = ['default', 'large_text', 'extra_large_text']
  .map((id) => planLayout({ presetId: id, widthPx: 390, heightPx: 844 }).fontPx);
ok(fonts[0] < fonts[1] && fonts[1] < fonts[2], `글씨 단조 ${fonts}`);
ok(planLayout({ presetId: 'extra_large_text', widthPx: 390, heightPx: 844 }).smallFontPx >= 19, '아주 큰 글씨 최소 19');

ok(planLayout({ preset: custom.preset, widthPx: 390, heightPx: 844 }).ok, '합성 프리셋 레이아웃');
ok(!planLayout({ preset: { ...base, touchScale: 0.5 }, widthPx: 390, heightPx: 844 }).ok, '변조 프리셋 레이아웃 거부');

const evilLayout = { presetId: 'default', heightPx: 844 };
Object.defineProperty(evilLayout, 'widthPx', { enumerable: true, get() { getterCalls++; throw new Error('boom'); } });
ok(!planLayout(evilLayout).ok && getterCalls === 0, '레이아웃 getter 미실행');

console.log(`QA ${pass} pass, ${fail} fail`);
process.exit(fail ? 1 : 0);
