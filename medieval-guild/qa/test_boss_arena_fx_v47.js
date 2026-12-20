// AAA4 QA — boss_arena_fx_v47
import {
  VERIFICATION_LEVELS, TARGET_OUTLINES, BOSS_ARENAS, LIMITS,
  validateOutline, validateArena, validateCatalog, getOutline, getArena,
  listOutlines, listArenas, planTargetOutline, planArenaPhase, samplePulse,
} from '../src/rpg/boss_arena_fx_v47.js';

let pass = 0, fail = 0;
const t = (name, cond) => { if (cond) pass++; else { fail++; console.log('FAIL', name); } };
const clone = (v) => JSON.parse(JSON.stringify(v));

t('levels', VERIFICATION_LEVELS.data === 'module-qa-only' && VERIFICATION_LEVELS.render === 'not-verified');
t('catalog ok', validateCatalog().ok);
t('outlines 4', listOutlines().length === 4);
t('arenas 3', listArenas().length === 3);
for (const o of TARGET_OUTLINES) t('outline ' + o.kind, validateOutline(o).ok);
for (const a of BOSS_ARENAS) t('arena ' + a.bossId, validateArena(a).ok);
t('getOutline boss', getOutline('boss').color === '#ff2a1a');
t('getOutline bad', getOutline('constructor') === null && getOutline(3) === null);
t('getArena', getArena('abyss_avatar').radiusM === 22);
t('getArena bad', getArena('paladin') === null);

// 반례: 색 규격
let o = clone(TARGET_OUTLINES[0]); o.color = '#2e7de3'; t('blue outline rejected', !validateOutline(o).ok);
o = clone(TARGET_OUTLINES[0]); o.color = 'red'; t('named color rejected', !validateOutline(o).ok);
o = clone(TARGET_OUTLINES[0]); o.widthPx = 500; t('huge width rejected', !validateOutline(o).ok);
o = clone(TARGET_OUTLINES[0]); o.widthPx = Number.MAX_VALUE; t('MAX_VALUE rejected', !validateOutline(o).ok);
o = clone(TARGET_OUTLINES[0]); o.labelKo = 123; t('numeric label rejected', !validateOutline(o).ok);
o = clone(TARGET_OUTLINES[0]); o.kind = 'constructor'; t('proto kind rejected', !validateOutline(o).ok);
o = clone(TARGET_OUTLINES[0]); o.opacity = 2; t('opacity>1 rejected', !validateOutline(o).ok);

let a = clone(BOSS_ARENAS[0]); a.baseColor = '#ffffff'; t('white base rejected', !validateArena(a).ok);
a = clone(BOSS_ARENAS[0]); a.accentColor = '#3a6ad4'; t('blue accent rejected', !validateArena(a).ok);
a = clone(BOSS_ARENAS[0]); a.particlesMobile = 500; t('mobile 500 rejected', !validateArena(a).ok);
a = clone(BOSS_ARENAS[0]); a.particlesMobile = a.particlesDesktop + 1; a.particlesDesktop = 100; t('mobile>desktop rejected', !validateArena(a).ok);
a = clone(BOSS_ARENAS[0]); a.rings[1].radiusM = a.rings[0].radiusM; t('ring order rejected', !validateArena(a).ok);
a = clone(BOSS_ARENAS[0]); a.rings[0].radiusM = 99; t('ring beyond arena rejected', !validateArena(a).ok);
a = clone(BOSS_ARENAS[0]); a.rings[0].runeCount = 500; t('rune cap rejected', !validateArena(a).ok);
a = clone(BOSS_ARENAS[0]); a.phaseScale[2].rotationScale = 0.6; t('phase non-monotonic rejected', !validateArena(a).ok);
a = clone(BOSS_ARENAS[0]); a.bossId = 'constructor'; t('proto boss rejected', !validateArena(a).ok);
a = clone(BOSS_ARENAS[0]); a.fogDensity = 1e250; t('huge fog rejected', !validateArena(a).ok);
a = clone(BOSS_ARENAS[0]); a.rings = [a.rings[0], , a.rings[2]]; t('sparse rings rejected', !validateArena(a).ok);

// 카탈로그 반례
t('dup kind rejected', !validateCatalog([TARGET_OUTLINES[0], TARGET_OUTLINES[0], TARGET_OUTLINES[1], TARGET_OUTLINES[2]], BOSS_ARENAS).ok);
t('missing boss rejected', !validateCatalog(TARGET_OUTLINES, BOSS_ARENAS.slice(0, 2)).ok);
t('sparse catalog rejected', !validateCatalog([TARGET_OUTLINES[0], , TARGET_OUTLINES[2], TARGET_OUTLINES[3]], BOSS_ARENAS).ok);

// getter 미실행
let calls = 0;
const evil = {}; Object.defineProperty(evil, 'kind', { enumerable: true, get() { calls++; throw new Error('x'); } });
t('getter outline fail-closed', !validateOutline(evil).ok && calls === 0);
t('getter plan fail-closed', !planTargetOutline(evil).ok && calls === 0);
t('getter arena plan fail-closed', !planArenaPhase(evil).ok && calls === 0);
const evil2 = clone(BOSS_ARENAS[0]);
Object.defineProperty(evil2, 'radiusM', { enumerable: false, get() { calls++; throw new Error('x'); } });
t('non-enum getter rejected', !validateArena(evil2).ok && calls === 0);

// 계획 함수
let p = planTargetOutline({ kind: 'boss', distanceM: 10, occluded: true });
t('boss through wall', p.ok && p.visibleThroughWall && p.opacity === 1);
p = planTargetOutline({ kind: 'normal', distanceM: 10, occluded: true });
t('normal occluded dim', p.ok && p.opacity < 0.75 && !p.visibleThroughWall);
p = planTargetOutline({ kind: 'elite', distanceM: 200, occluded: false, reducedMotion: true });
t('width clamp + reduced', p.ok && p.widthPx <= LIMITS.outlineWidthPx && p.pulseHz === 0);
t('plan bad distance', !planTargetOutline({ kind: 'boss', distanceM: 1e250, occluded: false }).ok);
t('plan bad kind', !planTargetOutline({ kind: 'archer', distanceM: 1, occluded: false }).ok);
t('plan null', !planTargetOutline(null).ok);

let q1 = planArenaPhase({ bossId: 'blood_lord', phase: 1, quality: 'desktop' });
let q3 = planArenaPhase({ bossId: 'blood_lord', phase: 3, quality: 'desktop' });
t('phase escalation', q1.ok && q3.ok && q3.particles > q1.particles
  && Math.abs(q3.rings[0].rotationDegPerSec) > Math.abs(q1.rings[0].rotationDegPerSec)
  && q3.lightIntensity > q1.lightIntensity);
let qm = planArenaPhase({ bossId: 'abyss_avatar', phase: 3, quality: 'mobile', reducedMotion: true });
t('mobile cap + reduced rotation', qm.ok && qm.particles <= LIMITS.particlesMobile
  && qm.rings.every((r) => r.rotationDegPerSec === 0));
t('arena bad phase', !planArenaPhase({ bossId: 'blood_lord', phase: 4, quality: 'desktop' }).ok);
t('arena bad quality', !planArenaPhase({ bossId: 'blood_lord', phase: 1, quality: 'ultra' }).ok);
t('arena bad boss', !planArenaPhase({ bossId: 'constructor', phase: 1, quality: 'desktop' }).ok);

t('pulse zero', samplePulse({ pulseHz: 0, tSec: 5 }).scale === 1);
const s = samplePulse({ pulseHz: 2, tSec: 0.125 });
t('pulse range', s.ok && s.scale >= 0.75 && s.scale <= 1);
t('pulse bad', !samplePulse({ pulseHz: 99, tSec: 0 }).ok && !samplePulse({ pulseHz: 1, tSec: -1 }).ok);

console.log(`QA ${pass} pass, ${fail} fail`);
process.exit(fail ? 1 : 0);
