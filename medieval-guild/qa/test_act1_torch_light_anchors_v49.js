// HHH1 QA — 횃불·화로·마법 수정 광원 앵커 검증 (node 실행)
import {
  LIGHT_ANCHORS, ZONES, KINDS, POOL_CAPS, validateAnchor, validateCatalog,
  getAnchor, listAnchors, getFlickerPreset, sampleFlicker, planLightPool,
} from '../src/rpg/act1_torch_light_anchors_v49.js';

let pass = 0, failCount = 0;
const eq = (name, cond) => { if (cond) pass++; else { failCount++; console.log('FAIL', name); } };
const clone = (o) => JSON.parse(JSON.stringify(o));

// 카탈로그 기본
eq('catalog ok', validateCatalog().ok && validateCatalog().count === 18);
eq('zone counts', listAnchors('arden_town').length === 6
  && listAnchors('catacombs').length === 7 && listAnchors('goddess_sanctuary').length === 5);
eq('all anchors valid', LIGHT_ANCHORS.every((a) => validateAnchor(a).ok));
eq('kinds covered', KINDS.every((k) => LIGHT_ANCHORS.some((a) => a.kind === k)));
eq('unknown anchor null', getAnchor('constructor') === null && getAnchor('nope') === null);
eq('unknown zone list null', listAnchors('harbor') === null);
eq('flicker presets', getFlickerPreset('torch_flicker')?.kind === 'torch'
  && getFlickerPreset('constructor') === null);

// 위조 앵커 거부
const torch = clone(getAnchor('town_gate_torch_l'));
eq('english label rejected', !validateAnchor({ ...torch, labelKo: 'Gate Torch' }).ok);
eq('numeric label rejected', !validateAnchor({ ...torch, labelKo: 123 }).ok);
eq('huge intensity rejected', !validateAnchor({ ...torch, intensityPct: 1e250 }).ok);
eq('max value radius rejected', !validateAnchor({ ...torch, radiusM: Number.MAX_VALUE }).ok);
eq('extra key rejected', !validateAnchor({ ...torch, receiptId: 'x' }).ok);
eq('out of bounds rejected', !validateAnchor({ ...torch, position: { ...torch.position, x: 999 } }).ok);
eq('unquantized coord rejected', !validateAnchor({ ...torch, position: { ...torch.position, x: 1.234 } }).ok);
eq('torch too low rejected', !validateAnchor({ ...torch, position: { ...torch.position, y: 0.5 } }).ok);
eq('cold torch color rejected', !validateAnchor({ ...torch, colorHex: 0x7fd4ff }).ok);
eq('torch shadow rejected', !validateAnchor({ ...torch, castShadow: true }).ok);
eq('wrong flicker rejected', !validateAnchor({ ...torch, flickerId: 'crystal_pulse' }).ok);
const crystal = clone(getAnchor('sanc_altar_crystal'));
eq('warm crystal color rejected', !validateAnchor({ ...crystal, colorHex: 0xff9a3c }).ok);
eq('crystal shadow rejected', !validateAnchor({ ...crystal, castShadow: true }).ok);
eq('decay tamper rejected', !validateAnchor({ ...torch, decayPct: 100 }).ok);
eq('catalog duplicate rejected', !validateCatalog([...LIGHT_ANCHORS.slice(0, 17), LIGHT_ANCHORS[0]]).ok);
eq('catalog missing rejected', !validateCatalog(LIGHT_ANCHORS.slice(0, 17)).ok);
const sparse = LIGHT_ANCHORS.slice(); delete sparse[3];
eq('sparse catalog rejected', !validateCatalog(sparse).ok);
const tooClose = clone(LIGHT_ANCHORS);
tooClose[1].position = { x: -3, y: 3.0, z: 38 };
eq('too close anchors rejected', !validateCatalog(tooClose).ok);

// 던지는 getter 미실행
let getterCalls = 0;
const evil = { ...clone(getAnchor('town_market_brazier')) };
Object.defineProperty(evil, 'position', { enumerable: true, get() { getterCalls++; throw new Error('boom'); } });
eq('getter anchor rejected no call', !validateAnchor(evil).ok && getterCalls === 0);
const evilReq = { zone: 'arden_town', camera: { x: 0, y: 2, z: 10 } };
Object.defineProperty(evilReq, 'maxLights', { enumerable: false, get() { getterCalls++; throw new Error('boom'); } });
eq('getter pool request rejected no call', !planLightPool(evilReq).ok && getterCalls === 0);
const evilCam = { zone: 'arden_town', camera: { y: 2, z: 10 } };
Object.defineProperty(evilCam.camera, 'x', { enumerable: true, get() { getterCalls++; throw new Error('boom'); } });
eq('getter camera rejected no call', !planLightPool(evilCam).ok && getterCalls === 0);

// 깜빡임: 결정론 + 진폭 상한 + 수정이 횃불보다 잔잔함
const f1 = sampleFlicker({ anchorId: 'town_gate_torch_l', timeMs: 1234 });
const f2 = sampleFlicker({ anchorId: 'town_gate_torch_l', timeMs: 1234 });
eq('flicker deterministic', f1.ok && f1.multiplierPct === f2.multiplierPct && f1.intensityPct === f2.intensityPct);
let torchSwing = 0, crystalSwing = 0;
for (let t = 0; t < 5000; t += 37) {
  torchSwing = Math.max(torchSwing, Math.abs(sampleFlicker({ anchorId: 'town_gate_torch_l', timeMs: t }).multiplierPct - 100));
  crystalSwing = Math.max(crystalSwing, Math.abs(sampleFlicker({ anchorId: 'sanc_altar_crystal', timeMs: t }).multiplierPct - 100));
}
eq('torch amplitude cap', torchSwing <= 18 && torchSwing >= 10);
eq('crystal amplitude cap', crystalSwing <= 7 && crystalSwing < torchSwing);
let reducedSwing = 0;
for (let t = 0; t < 5000; t += 37) {
  reducedSwing = Math.max(reducedSwing,
    Math.abs(sampleFlicker({ anchorId: 'town_gate_torch_l', timeMs: t, reducedMotion: true }).multiplierPct - 100));
}
eq('reduced motion dampens', reducedSwing <= 6);
eq('flicker bad anchor', !sampleFlicker({ anchorId: 'constructor', timeMs: 0 }).ok);
eq('flicker huge time', !sampleFlicker({ anchorId: 'town_gate_torch_l', timeMs: 1e250 }).ok);
eq('flicker negative time', !sampleFlicker({ anchorId: 'town_gate_torch_l', timeMs: -1 }).ok);

// 풀 배정: 품질 상한, 슬롯 연속, 나머지는 emissive
const townCam = { x: 0, y: 2, z: 10 };
const low = planLightPool({ zone: 'arden_town', camera: townCam, quality: 'low', timeMs: 1000 });
eq('low pool cap 4', low.ok && low.slots.length <= POOL_CAPS.low.maxLights && low.shadowLights === 0);
eq('low slots sequential', low.slots.every((s, i) => s.slot === i));
eq('low emissive remainder', low.slots.length + low.emissiveOnly.length === 6);
const high = planLightPool({ zone: 'arden_town', camera: townCam, quality: 'high', maxLights: 12, timeMs: 1000 });
eq('high pool more lights', high.ok && high.slots.length >= low.slots.length && high.shadowLights <= 2);
const capped = planLightPool({ zone: 'arden_town', camera: townCam, quality: 'low', maxLights: 12 });
eq('requested lights clamped to quality', capped.ok && capped.maxLights === 4 && capped.slots.length <= 4);
const nearMarket = planLightPool({ zone: 'arden_town', camera: { x: 0, y: 2, z: 9 }, quality: 'low' });
eq('nearest anchor gets slot', nearMarket.slots[0].anchorId === 'town_market_brazier');
const farAway = planLightPool({ zone: 'catacombs', camera: { x: 0, y: 2, z: 200 }, quality: 'high' });
eq('far camera no active lights', farAway.ok && farAway.slots.length === 0 && farAway.emissiveOnly.length === 7);
const bossGate = planLightPool({ zone: 'catacombs', camera: { x: 0, y: 2, z: -80 }, quality: 'medium', timeMs: 500 });
eq('boss gate crystal lit', bossGate.slots.some((s) => s.anchorId === 'cata_boss_gate_crystal'));
eq('medium shadow cap 1', bossGate.shadowLights <= 1);
eq('pool intensity flickers', bossGate.slots.every((s) => Number.isInteger(s.intensityPct) && s.intensityPct > 0));
eq('pool bad zone', !planLightPool({ zone: 'harbor', camera: townCam }).ok);
eq('pool bad quality', !planLightPool({ zone: 'arden_town', camera: townCam, quality: 'ultra' }).ok);
eq('pool huge camera', !planLightPool({ zone: 'arden_town', camera: { x: 1e250, y: 2, z: 0 } }).ok);
// 닷 보완: 실제 카메라 연속 좌표(y=12.601 등)도 정상 입력이다.
eq('pool continuous camera y', planLightPool({ zone: 'arden_town', camera: { x: 0.123, y: 12.601, z: 9.987 }, quality: 'low' }).ok);
eq('pool continuous camera xyz', planLightPool({ zone: 'catacombs', camera: { x: -3.14159, y: 2.71828, z: -80.001 }, quality: 'medium' }).ok);
eq('pool camera out of range still rejected', !planLightPool({ zone: 'arden_town', camera: { x: 0, y: 100.001, z: 0 } }).ok);
eq('pool bad maxLights', !planLightPool({ zone: 'arden_town', camera: townCam, maxLights: 0 }).ok);
eq('pool flag type', !planLightPool({ zone: 'arden_town', camera: townCam, reducedMotion: 'yes' }).ok);
for (const zone of ZONES) {
  const plan = planLightPool({ zone, camera: { x: 0, y: 2, z: 0 }, quality: 'high' });
  eq(`${zone} pool covers anchors`, plan.ok
    && plan.slots.length + plan.emissiveOnly.length === listAnchors(zone).length);
}

console.log(`HHH1 QA: ${pass} pass, ${failCount} fail`);
if (failCount) process.exit(1);
