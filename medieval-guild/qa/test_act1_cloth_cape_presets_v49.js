// HHH3 QA — cloth cape/dress/sleeve presets. Run: node qa/test_act1_cloth_cape_presets_v49.js
import {
  CLOTH_PRESETS, CLOTH_OWNERS, CLOTH_GARMENTS, VERIFICATION_LEVELS,
  getPreset, listPresets, validatePreset, validateCatalog,
  planClothStep, planQualityBudget,
} from '../src/rpg/act1_cloth_cape_presets_v49.js';

let pass = 0;
let fail = 0;
function check(name, cond) {
  if (cond) { pass += 1; } else { fail += 1; console.error(`FAIL ${name}`); }
}
function baseStep(over = {}) {
  return {
    presetId: 'hero_cape', dtSec: 1 / 60, windSpeedMps: 5, windRelativeDeg: 0,
    characterSpeedMps: 3, pitchDeg: 8, pitchVelDegPerSec: 0,
    yawDeg: 0, yawVelDegPerSec: 0, quality: 'desktop', reducedMotion: false,
    ...over,
  };
}

check('catalog validates', validateCatalog(CLOTH_PRESETS.map((p) => ({ ...p, palette: [...p.palette] }))).ok);
check('catalog size 10', CLOTH_PRESETS.length === 10);
for (const owner of CLOTH_OWNERS) {
  check(`owner ${owner} covered`, listPresets({ owner }).length >= 1);
}
for (const garment of CLOTH_GARMENTS) {
  check(`garment ${garment} covered`, listPresets({ garment }).length >= 1);
}
check('goddess dress+sleeve+cape', listPresets({ owner: 'goddess' }).length === 3);
check('companions covered', ['corvan', 'ria', 'asel'].every((o) => listPresets({ owner: o }).length >= 1));
check('korean labels', CLOTH_PRESETS.every((p) => /[가-힣]/.test(p.labelKo) && /[가-힣]/.test(p.ownerLabelKo)));
check('particle counts', CLOTH_PRESETS.every((p) => p.particleCount === p.segmentRows * p.segmentCols));
check('mobile <= desktop', CLOTH_PRESETS.every((p) => p.constraintIterationsMobile <= p.constraintIterationsDesktop
  && p.substepsMobile <= p.substepsDesktop));
check('angle limits sane', CLOTH_PRESETS.every((p) => p.maxPitchDeg > p.restPitchDeg
  && p.maxPitchDeg <= 90 && p.maxYawDeg > 0 && p.maxRollDeg > 0));
check('physics params sane', CLOTH_PRESETS.every((p) => p.stiffness > 0 && p.dampingRatio > 0
  && p.dampingRatio < 1 && p.massKg > 0 && p.maxStretchRatio > 1 && p.maxStretchRatio <= 1.2));
check('goddess floatier than hero', getPreset('goddess_dress').gravityScale < getPreset('hero_cape').gravityScale);
check('verification levels', VERIFICATION_LEVELS.integration === 'unverified'
  && VERIFICATION_LEVELS.device === 'unverified');

const copy = getPreset('hero_cape');
copy.stiffness = 999;
copy.palette[0] = '#000000';
check('getPreset copy isolated', getPreset('hero_cape').stiffness !== 999
  && getPreset('hero_cape').palette[0] !== '#000000');
check('getPreset unknown', getPreset('constructor') === null && getPreset('__proto__') === null
  && getPreset(42) === null && getPreset(null) === null);
check('listPresets bad filter', listPresets({ owner: 'paladin' }) === null
  && listPresets({ garment: 'hat' }) === null && listPresets({ extra: 1 }) === null);
check('listPresets all', listPresets().length === 10 && listPresets({}).length === 10);

const hero = getPreset('hero_cape');
check('validate ok', validatePreset(hero).ok);
check('validate tampered stiffness', !validatePreset({ ...hero, stiffness: 999 }).ok);
check('validate tampered palette', !validatePreset({ ...hero, palette: ['#000000', hero.palette[1]] }).ok);
check('validate english label tamper', !validatePreset({ ...hero, labelKo: 'Hero Cape' }).ok);
check('validate extra key', !validatePreset({ ...hero, glow: 1 }).ok);
check('validate missing key', (() => { const c = { ...hero }; delete c.massKg; return !validatePreset(c).ok; })());
check('validate unknown id', !validatePreset({ ...hero, id: 'hero_cape2' }).ok);
check('validate null/array', !validatePreset(null).ok && !validatePreset([]).ok);
let getterCalls = 0;
const evil = { ...hero };
Object.defineProperty(evil, 'stiffness', { enumerable: true, get() { getterCalls += 1; throw new Error('boom'); } });
check('throwing getter not invoked', !validatePreset(evil).ok && getterCalls === 0);
const evilHidden = { ...hero };
Object.defineProperty(evilHidden, 'secret', { enumerable: false, get() { getterCalls += 1; throw new Error('boom'); } });
check('non-enumerable getter rejected', !validatePreset(evilHidden).ok && getterCalls === 0);

const full = CLOTH_PRESETS.map((p) => ({ ...p, palette: [...p.palette] }));
check('catalog duplicate', !validateCatalog([...full.slice(0, 9), full[0]]).ok);
check('catalog missing', !validateCatalog(full.slice(0, 9)).ok);
const sparse = [...full];
delete sparse[3];
check('catalog sparse', !validateCatalog(sparse).ok);
check('catalog non-array', !validateCatalog('nope').ok && !validateCatalog(null).ok);

const step = planClothStep(baseStep());
check('step ok', step.ok && step.presetId === 'hero_cape' && step.substeps === 4);
check('headwind+run lifts pitch', step.targetPitchDeg > getPreset('hero_cape').restPitchDeg
  && step.pitchDeg > 8);
const tail = planClothStep(baseStep({ windRelativeDeg: 180, characterSpeedMps: 0 }));
check('tailwind lowers target', tail.ok && tail.targetPitchDeg < step.targetPitchDeg);
const side = planClothStep(baseStep({ windRelativeDeg: 90, characterSpeedMps: 0 }));
check('side wind yaws', side.ok && side.targetYawDeg > 0 && side.yawDeg > 0);
const sideNeg = planClothStep(baseStep({ windRelativeDeg: -90, characterSpeedMps: 0 }));
check('side wind sign', sideNeg.ok && sideNeg.targetYawDeg < 0);
const mobile = planClothStep(baseStep({ quality: 'mobile' }));
check('mobile fewer substeps', mobile.ok && mobile.substeps < step.substeps
  && mobile.constraintIterations <= step.constraintIterations);
const reduced = planClothStep(baseStep({ reducedMotion: true, windSpeedMps: 20 }));
const fullMotion = planClothStep(baseStep({ windSpeedMps: 20 }));
check('reduced motion calmer', reduced.ok && fullMotion.ok
  && reduced.targetPitchDeg < fullMotion.targetPitchDeg);
check('deterministic', JSON.stringify(planClothStep(baseStep())) === JSON.stringify(step));

let state = { pitchDeg: 8, pitchVelDegPerSec: 0, yawDeg: 0, yawVelDegPerSec: 0 };
let settled = null;
for (let i = 0; i < 600; i += 1) {
  settled = planClothStep(baseStep({ ...state, windSpeedMps: 8, windRelativeDeg: 30 }));
  if (!settled.ok) break;
  state = {
    pitchDeg: settled.pitchDeg, pitchVelDegPerSec: settled.pitchVelDegPerSec,
    yawDeg: settled.yawDeg, yawVelDegPerSec: settled.yawVelDegPerSec,
  };
}
check('settles near target', settled.ok
  && Math.abs(settled.pitchDeg - settled.targetPitchDeg) < 0.5
  && Math.abs(settled.yawDeg - settled.targetYawDeg) < 0.5);
check('settled within limits', Math.abs(settled.pitchDeg) <= getPreset('hero_cape').maxPitchDeg
  && Math.abs(settled.yawDeg) <= getPreset('hero_cape').maxYawDeg);

for (const p of CLOTH_PRESETS) {
  const r = planClothStep(baseStep({
    presetId: p.id, dtSec: 0.1, windSpeedMps: 40, windRelativeDeg: 45,
    characterSpeedMps: 15, pitchDeg: p.maxPitchDeg, pitchVelDegPerSec: 720,
    yawDeg: p.maxYawDeg, yawVelDegPerSec: 720,
  }));
  check(`clamp ${p.id}`, r.ok && r.pitchDeg <= p.maxPitchDeg && r.yawDeg <= p.maxYawDeg
    && Number.isFinite(r.pitchDeg) && Number.isFinite(r.yawDeg));
  const rNeg = planClothStep(baseStep({
    presetId: p.id, dtSec: 0.1, windSpeedMps: 40, windRelativeDeg: 225,
    characterSpeedMps: 0, pitchDeg: -p.maxPitchDeg, pitchVelDegPerSec: -720,
    yawDeg: -p.maxYawDeg, yawVelDegPerSec: -720,
  }));
  check(`clamp-neg ${p.id}`, rNeg.ok && rNeg.pitchDeg >= -p.maxPitchDeg && rNeg.yawDeg >= -p.maxYawDeg);
}

check('step unknown preset', !planClothStep(baseStep({ presetId: 'nope' })).ok);
check('step prototype preset', !planClothStep(baseStep({ presetId: 'constructor' })).ok);
check('step dt zero/huge', !planClothStep(baseStep({ dtSec: 0 })).ok
  && !planClothStep(baseStep({ dtSec: 1 })).ok
  && !planClothStep(baseStep({ dtSec: Number.MAX_VALUE })).ok);
check('step wind huge/NaN', !planClothStep(baseStep({ windSpeedMps: 1e250 })).ok
  && !planClothStep(baseStep({ windSpeedMps: NaN })).ok
  && !planClothStep(baseStep({ windSpeedMps: Infinity })).ok);
check('step state beyond limit', !planClothStep(baseStep({ pitchDeg: 999 })).ok
  && !planClothStep(baseStep({ yawDeg: -999 })).ok);
check('step velocity huge', !planClothStep(baseStep({ pitchVelDegPerSec: 1e250 })).ok);
check('step bad quality', !planClothStep(baseStep({ quality: 'ultra' })).ok);
check('step reducedMotion shape', !planClothStep(baseStep({ reducedMotion: 'yes' })).ok);
check('step extra key', !planClothStep({ ...baseStep(), receiptId: 'x' }).ok);
check('step missing key', (() => { const c = baseStep(); delete c.dtSec; return !planClothStep(c).ok; })());
const evilStep = baseStep();
Object.defineProperty(evilStep, 'windSpeedMps', { enumerable: true, get() { getterCalls += 1; throw new Error('boom'); } });
check('step getter not invoked', !planClothStep(evilStep).ok && getterCalls === 0);

const allIds = CLOTH_PRESETS.map((p) => p.id);
const budgetDesktop = planQualityBudget({ presetIds: allIds, quality: 'desktop' });
const budgetMobile = planQualityBudget({ presetIds: allIds, quality: 'mobile' });
check('budget ok', budgetDesktop.ok && budgetMobile.ok);
check('budget particles sum', budgetDesktop.particles
  === CLOTH_PRESETS.reduce((s, p) => s + p.particleCount, 0));
check('budget mobile cheaper', budgetMobile.constraintSolves < budgetDesktop.constraintSolves);
check('budget within caps', budgetDesktop.withinBudget && budgetMobile.withinBudget);
check('budget empty', planQualityBudget({ presetIds: [], quality: 'mobile' }).withinBudget === true);
check('budget duplicate', !planQualityBudget({ presetIds: ['hero_cape', 'hero_cape'], quality: 'desktop' }).ok);
check('budget unknown', !planQualityBudget({ presetIds: ['nope'], quality: 'desktop' }).ok);
const sparseIds = ['hero_cape', , 'ria_cape'];
check('budget sparse', !planQualityBudget({ presetIds: sparseIds, quality: 'desktop' }).ok);
check('budget bad quality', !planQualityBudget({ presetIds: allIds, quality: 'ultra' }).ok);
check('budget extra key', !planQualityBudget({ presetIds: allIds, quality: 'desktop', x: 1 }).ok);

console.log(`HHH3 cloth cape presets QA: ${pass} pass, ${fail} fail`);
if (fail > 0) process.exit(1);
