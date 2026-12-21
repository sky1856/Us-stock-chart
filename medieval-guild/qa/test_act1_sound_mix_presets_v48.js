// EEE6 QA — 사운드 믹스 프리셋 검증 (node 실행)
import {
  SOUND_MIX_PRESETS, ZONES, validatePreset, validateCatalog, getPreset, listPresets,
  sampleCrossfade, planTransition, planDuck,
} from '../src/rpg/act1_sound_mix_presets_v48.js';

let pass = 0, failCount = 0;
const eq = (name, cond) => { if (cond) pass++; else { failCount++; console.log('FAIL', name); } };
const clone = (o) => JSON.parse(JSON.stringify(o));

// 카탈로그 기본
eq('catalog ok', validateCatalog().ok && validateCatalog().count === 5);
eq('zones coverage', ZONES.every((z) => getPreset(z)?.zone === z));
eq('list length', listPresets().length === 5);
eq('unknown zone null', getPreset('constructor') === null && getPreset('harbor') === null);
eq('all presets valid', SOUND_MIX_PRESETS.every((p) => validatePreset(p).ok));

// 위조 프리셋 거부
const boss = clone(getPreset('boss'));
eq('boss track swap rejected', !validatePreset({ ...boss, bgmTrackId: 'bgm_arden_town' }).ok);
eq('boss quiet rejected', !validatePreset({ ...boss, volumes: { ...boss.volumes, bgm: 30 } }).ok);
eq('boss slow fade rejected', !validatePreset({ ...boss, crossfadeMs: 4000 }).ok);
const cut = clone(getPreset('cutscene'));
eq('cutscene voice low rejected', !validatePreset({ ...cut, volumes: { ...cut.volumes, voice: 50 } }).ok);
eq('english label rejected', !validatePreset({ ...cut, labelKo: 'Cutscene' }).ok);
eq('numeric label rejected', !validatePreset({ ...cut, labelKo: 123 }).ok);
eq('huge volume rejected', !validatePreset({ ...cut, volumes: { ...cut.volumes, bgm: 1e250 } }).ok);
eq('max value rejected', !validatePreset({ ...cut, crossfadeMs: Number.MAX_VALUE }).ok);
eq('extra key rejected', !validatePreset({ ...cut, receiptId: 'x' }).ok);
eq('duck attack>release rejected', !validatePreset({ ...cut, duck: { ...cut.duck, attackMs: 900, releaseMs: 100 } }).ok);
eq('catalog duplicate rejected', !validateCatalog([...SOUND_MIX_PRESETS.slice(0, 4), SOUND_MIX_PRESETS[0]]).ok);
eq('catalog missing rejected', !validateCatalog(SOUND_MIX_PRESETS.slice(0, 4)).ok);
const sparse = SOUND_MIX_PRESETS.slice(); delete sparse[2];
eq('sparse catalog rejected', !validateCatalog(sparse).ok);

// 던지는 getter 미실행
let getterCalls = 0;
const evil = { ...clone(getPreset('town')) };
Object.defineProperty(evil, 'volumes', { enumerable: true, get() { getterCalls++; throw new Error('boom'); } });
eq('getter preset rejected no call', !validatePreset(evil).ok && getterCalls === 0);
const evilReq = { fromZone: 'town', toZone: 'boss' };
Object.defineProperty(evilReq, 'masterPct', { enumerable: false, get() { getterCalls++; throw new Error('boom'); } });
eq('getter request rejected no call', !planTransition(evilReq).ok && getterCalls === 0);

// 크로스페이드 곡선
for (const curve of ['linear', 'equal_power', 'smoothstep']) {
  const a = sampleCrossfade(curve, 0), b = sampleCrossfade(curve, 1), m = sampleCrossfade(curve, 0.5);
  eq(`${curve} endpoints`, a.fromGain === 1 && a.toGain === 0 && b.fromGain === 0 && b.toGain === 1);
  eq(`${curve} midpoint`, m.fromGain > 0 && m.toGain > 0);
}
eq('equal power midpoint ~0.707', Math.abs(sampleCrossfade('equal_power', 0.5).toGain - 0.7071) < 0.001);
eq('crossfade t out rejected', !sampleCrossfade('linear', 1.5).ok && !sampleCrossfade('linear', NaN).ok);
eq('crossfade curve rejected', !sampleCrossfade('constructor', 0.5).ok);

// 전환 계획
const toBoss = planTransition({ fromZone: 'catacombs', toZone: 'boss' });
eq('boss transition', toBoss.ok && toBoss.trackChange && toBoss.crossfadeMs === 800 && toBoss.volumes.bgm === 80);
const same = planTransition({ fromZone: 'town', toZone: 'town' });
eq('same zone no fade', same.ok && !same.trackChange && same.crossfadeMs === 0);
const userVol = planTransition({ fromZone: 'town', toZone: 'field', masterPct: 50, bgmPct: 50, sfxPct: 100 });
eq('user volume scaling', userVol.volumes.bgm === 14 && userVol.volumes.sfx === 38 && userVol.volumes.voice === 40);
const muted = planTransition({ fromZone: 'town', toZone: 'boss', muted: true });
eq('muted zero', Object.values(muted.volumes).every((v) => v === 0));
const reduced = planTransition({ fromZone: 'town', toZone: 'cutscene', reducedMotion: true });
eq('reduced motion fade cap', reduced.crossfadeMs === 800);
eq('transition bad zone', !planTransition({ fromZone: 'town', toZone: 'harbor' }).ok);
eq('transition huge volume', !planTransition({ fromZone: 'town', toZone: 'boss', masterPct: 1e250 }).ok);
eq('transition flag type', !planTransition({ fromZone: 'town', toZone: 'boss', muted: 'yes' }).ok);

// 덕킹
const duck = planDuck({ zone: 'cutscene', trigger: 'cutscene_dialogue', active: true });
eq('cutscene duck halves bgm', duck.ok && duck.ducked && duck.bgmPct === 18);
const noDuck = planDuck({ zone: 'cutscene', trigger: 'boss_roar', active: true });
eq('mismatched trigger no duck', noDuck.ok && !noDuck.ducked && noDuck.bgmPct === 35);
const inactive = planDuck({ zone: 'boss', trigger: 'boss_roar', active: false });
eq('inactive no duck', inactive.ok && !inactive.ducked && inactive.bgmPct === 80);
eq('duck bad input', !planDuck({ zone: 'boss', trigger: 'constructor', active: true }).ok);

console.log(`EEE6 QA: ${pass} pass, ${failCount} fail`);
if (failCount) process.exit(1);
