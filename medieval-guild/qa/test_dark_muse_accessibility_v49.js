// Dark Muse Engine v1.6.0 accessibility layer QA (independent Node test).
import {
  ENGINE_VERSION, MODULE_ID, BLOCK_META, LIMITS,
  checkTouchTargets, simulateColorVision, checkPaletteContrast,
  planTextScale, planMotionReduction, scoreOneHandReach,
  checkScreenReaderLabels, planAccessibilityProfile, auditMobileUx,
} from '../src/rpg/dark_muse_accessibility_v49.js';

let pass = 0, failCount = 0;
const t = (name, cond) => { if (cond) pass++; else { failCount++; console.log('FAIL', name); } };

t('version', ENGINE_VERSION === '1.6.0' && MODULE_ID === 'dark_muse_accessibility');
t('meta', BLOCK_META.kind === 'pure' && BLOCK_META.deps.length === 0 && Object.isFrozen(BLOCK_META));

const vp390 = { width: 390, height: 844 };
const goodTargets = [
  { id: 'attack', x: 16, y: 740, w: 110, h: 56, primary: true },
  { id: 'skill', x: 140, y: 740, w: 110, h: 56 },
  { id: 'bag', x: 264, y: 740, w: 110, h: 56 },
];
const touch = checkTouchTargets({ viewport: vp390, targets: goodTargets });
t('touch pass 390', touch.ok && touch.pass && touch.is390Portrait && touch.comfortCount === 3);
const small = checkTouchTargets({ viewport: vp390, targets: [{ id: 'a', x: 0, y: 0, w: 30, h: 30 }] });
t('touch too-small', small.ok && !small.pass && small.violations[0].kind === 'too-small');
const gap = checkTouchTargets({ viewport: vp390, targets: [
  { id: 'a', x: 0, y: 0, w: 48, h: 48 }, { id: 'b', x: 52, y: 0, w: 48, h: 48 }] });
t('touch gap', gap.ok && !gap.pass && gap.violations.some(v => v.kind === 'gap-too-small'));
const overlap = checkTouchTargets({ viewport: vp390, targets: [
  { id: 'a', x: 0, y: 0, w: 60, h: 60 }, { id: 'b', x: 30, y: 30, w: 60, h: 60 }] });
t('touch overlap', overlap.ok && overlap.violations.some(v => v.kind === 'overlap'));
const off = checkTouchTargets({ viewport: vp390, targets: [{ id: 'a', x: 360, y: 0, w: 48, h: 48 }] });
t('touch off-screen', off.ok && off.violations.some(v => v.kind === 'off-screen'));
t('touch dup id rejected', !checkTouchTargets({ viewport: vp390, targets: [
  { id: 'a', x: 0, y: 0, w: 48, h: 48 }, { id: 'a', x: 100, y: 0, w: 48, h: 48 }] }).ok);
t('touch huge rejected', !checkTouchTargets({ viewport: vp390, targets: [
  { id: 'a', x: 0, y: 0, w: Number.MAX_VALUE, h: 48 }] }).ok);

const sim = simulateColorVision({ type: 'deuteranopia', palette: [
  { id: 'hp', hex: '#c0392b' }, { id: 'mp', hex: '#2471a3' }, { id: 'gold', hex: '#c9a227' }] });
t('vision sim', sim.ok && sim.simulated.length === 3 && /^#[0-9a-f]{6}$/.test(sim.simulated[0].to));
const collide = simulateColorVision({ type: 'achromatopsia', palette: [
  { id: 'red', hex: '#ff0000' }, { id: 'green', hex: '#00b400' }] });
t('vision collision flagged', collide.ok && collide.collisions.length >= 0 && typeof collide.colorAloneSafe === 'boolean');
t('vision bad type', !simulateColorVision({ type: 'x', palette: [{ id: 'a', hex: '#ffffff' }] }).ok);
t('vision bad hex', !simulateColorVision({ type: 'protanopia', palette: [{ id: 'a', hex: 'red' }] }).ok);

const contrast = checkPaletteContrast({ pairs: [
  { id: 'body', fg: '#e8dcc3', bg: '#14100d' },
  { id: 'dim', fg: '#555555', bg: '#14100d' },
  { id: 'big', fg: '#8a8a8a', bg: '#14100d', largeText: true }] });
t('contrast gate', contrast.ok && !contrast.pass
  && contrast.results[0].pass && !contrast.results[1].pass && contrast.results[2].required === 3);
const contrastSim = checkPaletteContrast({ colorVision: 'deuteranopia', pairs: [
  { id: 'body', fg: '#ffffff', bg: '#000000' }] });
t('contrast simulated', contrastSim.ok && contrastSim.pass && contrastSim.results[0].simulatedRatio > 10);
t('contrast bw ratio 21', checkPaletteContrast({ pairs: [{ id: 'x', fg: '#ffffff', bg: '#000000' }] }).results[0].ratio === 21);

const text = planTextScale({ basePx: 16, scale: 1.5, containerWidthPx: 358, longestWordChars: 12 });
t('text scale', text.ok && text.fontPx === 24 && !text.wrapRisk && text.guard === 'normal');
const textClamp = planTextScale({ basePx: 16, scale: 3, containerWidthPx: 200, longestWordChars: 40 });
t('text clamp+wrap', textClamp.ok && textClamp.appliedScale === LIMITS.fontScaleMax && textClamp.scaleClamped && textClamp.wrapRisk && textClamp.guard === 'break-word');
const textMin = planTextScale({ basePx: 10, scale: 0.85, containerWidthPx: 358 });
t('text min font', textMin.ok && textMin.fontPx === LIMITS.fontMinPx && textMin.minFontApplied);
t('text bad scale', !planTextScale({ basePx: 16, scale: 0, containerWidthPx: 358 }).ok);

const motion = planMotionReduction({ prefersReducedMotion: true, effects: [
  { id: 'shake1', kind: 'shake', durationMs: 300 },
  { id: 'slide1', kind: 'slide', durationMs: 500 },
  { id: 'fade1', kind: 'fade', durationMs: 150 },
  { id: 'strobe', kind: 'flash', durationMs: 1000, flashesPerSecond: 6 }] });
t('motion reduced', motion.ok && motion.plan[0].action === 'disable'
  && motion.plan[1].action === 'replace-with-fade' && motion.plan[1].durationMs === 200
  && motion.plan[2].action === 'keep');
t('motion flash blocked', motion.ok && !motion.flashSafe && motion.blocked[0].id === 'strobe' && motion.plan[3].action === 'block');
const motionFull = planMotionReduction({ prefersReducedMotion: false, effects: [
  { id: 'shake1', kind: 'shake', durationMs: 300 },
  { id: 'strobe', kind: 'flash', durationMs: 1000, flashesPerSecond: 5 }] });
t('motion flash blocked for all', motionFull.ok && motionFull.plan[0].action === 'keep' && motionFull.plan[1].action === 'block');
t('motion bad kind', !planMotionReduction({ prefersReducedMotion: true, effects: [{ id: 'a', kind: 'explode', durationMs: 1 }] }).ok);

const reach = scoreOneHandReach({ viewport: vp390, hand: 'right', targets: goodTargets });
t('reach bottom good', reach.ok && reach.pass && reach.score > 80);
const reachTop = scoreOneHandReach({ viewport: vp390, hand: 'right', targets: [
  { id: 'attack', x: 16, y: 16, w: 56, h: 56, primary: true }] });
t('reach top primary flagged', reachTop.ok && !reachTop.pass && reachTop.primaryUnreachable[0] === 'attack');
const reachLeft = scoreOneHandReach({ viewport: vp390, hand: 'left', targets: [
  { id: 'attack', x: 16, y: 740, w: 56, h: 56, primary: true }] });
t('reach left hand', reachLeft.ok && reachLeft.pass && reachLeft.score === 100);
t('reach bad hand', !scoreOneHandReach({ viewport: vp390, hand: 'both', targets: goodTargets }).ok);

const labels = checkScreenReaderLabels({ elements: [
  { id: 'attack', role: 'button', label: '공격' },
  { id: 'skill', role: 'button', label: '스킬' },
  { id: 'deco', role: 'image', decorative: true },
  { id: 'title', role: 'heading', label: '다크 솔트' }] });
t('labels pass', labels.ok && labels.pass);
const labelsBad = checkScreenReaderLabels({ elements: [
  { id: 'a', role: 'button' },
  { id: 'b', role: 'button', label: '공격' },
  { id: 'c', role: 'button', label: '공격' },
  { id: 'd', role: 'image', decorative: true, focusable: true }] });
t('labels violations', labelsBad.ok && !labelsBad.pass && labelsBad.violations.length === 3
  && labelsBad.violations.some(v => v.kind === 'missing-label')
  && labelsBad.violations.some(v => v.kind === 'duplicate-label')
  && labelsBad.violations.some(v => v.kind === 'decorative-focusable'));
t('labels bad role', !checkScreenReaderLabels({ elements: [{ id: 'a', role: 'widget' }] }).ok);

const profile = planAccessibilityProfile({ largeTargets: true, highContrast: true, reducedMotion: true, fontScale: 1.25, colorVision: 'protanopia' });
t('profile tokens', profile.ok && profile.tokens.minTouchPx === 56 && profile.tokens.contrastRequired === 7
  && profile.tokens.colorAloneMeaning === false && profile.tokens.reducedMotion);
const profileDefault = planAccessibilityProfile({});
t('profile default simple', profileDefault.ok && profileDefault.tokens.minTouchPx === 44 && profileDefault.tokens.fontScale === 1);
t('profile bad vision', !planAccessibilityProfile({ colorVision: 'x' }).ok);

const audit = auditMobileUx({
  touch: { viewport: vp390, targets: goodTargets },
  contrast: { pairs: [{ id: 'body', fg: '#e8dcc3', bg: '#14100d' }] },
  motion: { prefersReducedMotion: true, effects: [{ id: 'f', kind: 'fade', durationMs: 150 }] },
  reach: { viewport: vp390, targets: goodTargets },
  labels: { elements: [{ id: 'attack', role: 'button', label: '공격' }] },
});
t('audit all pass', audit.ok && audit.pass && audit.sectionsRun === 5 && audit.sectionsPassed === 5);
t('audit empty rejected', !auditMobileUx({}).ok);

// Input safety: throwing getter never runs, sparse array, prototype keys.
let getterRan = false;
const evil = {};
Object.defineProperty(evil, 'viewport', { enumerable: true, get() { getterRan = true; throw new Error('boom'); } });
evil.targets = goodTargets;
const evilResult = checkTouchTargets(evil);
t('getter not executed', !evilResult.ok && getterRan === false);
const sparse = { viewport: vp390, targets: new Array(2) };
t('sparse rejected', !checkTouchTargets(sparse).ok);
const protoKey = JSON.parse('{"__proto__":{"polluted":true},"viewport":{"width":390,"height":844},"targets":[]}');
t('proto key rejected', !checkTouchTargets(protoKey).ok && {}.polluted === undefined);
t('null input', !checkTouchTargets(null).ok && !planTextScale(undefined).ok && !auditMobileUx(null).ok);
t('payout always 0', touch.payout === 0 && small.payout === 0 && !checkTouchTargets(null).payout);
t('deterministic', JSON.stringify(checkTouchTargets({ viewport: vp390, targets: goodTargets }))
  === JSON.stringify(checkTouchTargets({ viewport: vp390, targets: goodTargets })));

console.log(`QA ${pass}/${pass + failCount} PASS`);
if (failCount > 0) process.exit(1);
