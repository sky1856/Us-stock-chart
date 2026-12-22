// 독립 Node QA: node medieval-guild/qa/test_act1_shore_magic_presets_v49.js
import assert from 'node:assert/strict';
import {
  VERIFICATION_LEVELS, FOAM_ZONE_IDS, MAGIC_MODES, MAGIC_SKILL_IDS,
  FOAM_ZONES, MAGIC_CIRCLE_PRESETS,
  validateFoamZone, validateMagicPreset, validateCatalogs,
  getFoamZone, listFoamZones, getMagicPreset, listMagicPresets, listMagicModes,
  planFoamZone, planMagicCircle, qualityBudget,
} from '../src/rpg/act1_shore_magic_presets_v49.js';

let pass = 0;
function ok(cond, msg) { assert.ok(cond, msg); pass += 1; }
function eq(a, b, msg) { assert.equal(a, b, msg); pass += 1; }
const clone = (v) => JSON.parse(JSON.stringify(v));

// 검증 수준 명시
eq(VERIFICATION_LEVELS.module, 'module_only');
eq(VERIFICATION_LEVELS.mainIntegration, 'not_integrated');
eq(VERIFICATION_LEVELS.realRender, 'unverified');
eq(VERIFICATION_LEVELS.realDevice, 'unverified');
ok(Object.isFrozen(VERIFICATION_LEVELS));

// 카탈로그 기본
eq(FOAM_ZONES.length, 5); eq(MAGIC_CIRCLE_PRESETS.length, 8);
eq(listMagicModes().join(','), 'cast,telegraph,heal,buff');
for (const m of MAGIC_MODES) eq(listMagicPresets(m).length, 2, `${m} 2 skills`);
eq(listMagicPresets('constructor'), null);
eq(listMagicPresets('__proto__'), null);
eq(listMagicPresets('nuke'), null);
for (const z of FOAM_ZONES) {
  ok(validateFoamZone(clone(z)).ok, `zone ${z.id}`);
  ok(z.mobileCap <= z.desktopCap, `mobile<=desktop ${z.id}`);
  eq(getFoamZone(z.id).nameKo, z.nameKo);
}
for (const p of MAGIC_CIRCLE_PRESETS) {
  ok(validateMagicPreset(clone(p)).ok, `preset ${p.skillId}`);
  eq(getMagicPreset(p.skillId).mode, p.mode);
}
ok(validateCatalogs({ foamZones: clone(FOAM_ZONES), magicPresets: clone(MAGIC_CIRCLE_PRESETS) }).ok);
ok(Object.isFrozen(FOAM_ZONES) && Object.isFrozen(FOAM_ZONES[0]));
eq(getFoamZone('constructor'), null); eq(getFoamZone('__proto__'), null);
eq(getMagicPreset('toString'), null); eq(getFoamZone(123), null); eq(getFoamZone(null), null);
// 반환 복사본 동결/원본 불변
const copy = getFoamZone('shore');
assert.throws(() => { copy.desktopCap = 1; }, TypeError); pass += 1;
eq(getFoamZone('shore').desktopCap, FOAM_ZONES[0].desktopCap);

// 던지는 getter 미실행 (열거/비열거 접근자)
let getterCalls = 0;
const evilZone = clone(FOAM_ZONES[0]);
Object.defineProperty(evilZone, 'densityPerM2', { enumerable: true, get() { getterCalls += 1; throw new Error('boom'); } });
eq(validateFoamZone(evilZone).ok, false); eq(getterCalls, 0);
const evilHidden = clone(FOAM_ZONES[0]);
Object.defineProperty(evilHidden, 'mobileCap', { enumerable: false, get() { getterCalls += 1; throw new Error('boom'); } });
eq(validateFoamZone(evilHidden).ok, false); eq(getterCalls, 0);
const evilExtra = clone(FOAM_ZONES[0]);
Object.defineProperty(evilExtra, 'secret', { enumerable: false, get() { getterCalls += 1; throw new Error('boom'); } });
eq(validateFoamZone(evilExtra).ok, false); eq(getterCalls, 0);
const evilMagic = clone(MAGIC_CIRCLE_PRESETS[0]);
Object.defineProperty(evilMagic, 'mode', { enumerable: false, get() { getterCalls += 1; throw new Error('boom'); } });
eq(validateMagicPreset(evilMagic).ok, false); eq(getterCalls, 0);
// 비열거 데이터/누락/추가 키/심볼/프로토타입 키
const hidden = clone(FOAM_ZONES[0]);
Object.defineProperty(hidden, 'id', { value: 'shore', enumerable: false });
eq(validateFoamZone(hidden).ok, false);
const missing = clone(FOAM_ZONES[0]); delete missing.riseSpeedMps;
eq(validateFoamZone(missing).ok, false);
eq(validateFoamZone({ ...clone(FOAM_ZONES[0]), extra: 1 }).ok, false);
eq(validateFoamZone({ ...clone(FOAM_ZONES[0]), [Symbol('x')]: 1 }).ok, false);
eq(validateFoamZone(JSON.parse('{"__proto__":{"polluted":1}}')).ok, false);
eq({}.polluted, undefined);
eq(validateFoamZone({ ...clone(FOAM_ZONES[0]), constructor: 1 }).ok, false);
eq(validateFoamZone(null).ok, false); eq(validateFoamZone([]).ok, false);
eq(validateFoamZone('shore').ok, false);
class Fake { constructor() { Object.assign(this, clone(FOAM_ZONES[0])); } }
eq(validateFoamZone(new Fake()).ok, false);
// null-prototype 객체는 허용
const nullProto = Object.assign(Object.create(null), clone(FOAM_ZONES[0]));
ok(validateFoamZone(nullProto).ok);

// 이름 거부: 숫자/영어/위조
for (const nameKo of ['123', 'Shore Foam', '해안 foam', '해', '', 42]) {
  eq(validateFoamZone({ ...clone(FOAM_ZONES[0]), nameKo }).ok, false, `name ${nameKo}`);
}
eq(validateFoamZone({ ...clone(FOAM_ZONES[0]), nameKo: '개울 물거품' }).ok, false); // 정식명 불일치
eq(validateFoamZone({ ...clone(FOAM_ZONES[0]), id: 'ocean' }).ok, false); // 구역 위조
eq(validateFoamZone({ ...clone(FOAM_ZONES[0]), id: '__proto__' }).ok, false);
eq(validateMagicPreset({ ...clone(MAGIC_CIRCLE_PRESETS[0]), mode: 'heal' }).ok, false); // 모드 위조
eq(validateMagicPreset({ ...clone(MAGIC_CIRCLE_PRESETS[0]), mode: 'nuke' }).ok, false);
eq(validateMagicPreset({ ...clone(MAGIC_CIRCLE_PRESETS[0]), skillId: 'constructor' }).ok, false);
eq(validateMagicPreset({ ...clone(MAGIC_CIRCLE_PRESETS[0]), nameKo: 'Ember Bolt' }).ok, false);

// 거대 수치/NaN/Infinity/타입
for (const bad of [1e250, Number.MAX_VALUE, NaN, Infinity, -Infinity, '14', null, true]) {
  eq(validateFoamZone({ ...clone(FOAM_ZONES[0]), densityPerM2: bad }).ok, false, `density ${bad}`);
  eq(validateMagicPreset({ ...clone(MAGIC_CIRCLE_PRESETS[0]), radiusM: bad }).ok, false, `radius ${bad}`);
}
eq(validateFoamZone({ ...clone(FOAM_ZONES[0]), mobileCap: FOAM_ZONES[0].desktopCap + 1 }).ok, false);
eq(validateFoamZone({ ...clone(FOAM_ZONES[0]), desktopCap: 10.5 }).ok, false);
eq(validateMagicPreset({ ...clone(MAGIC_CIRCLE_PRESETS[0]), opacity: 1.5 }).ok, false);
eq(validateMagicPreset({ ...clone(MAGIC_CIRCLE_PRESETS[0]), color: 'red' }).ok, false);
eq(validateMagicPreset({ ...clone(MAGIC_CIRCLE_PRESETS[0]), color: '#fff' }).ok, false);
eq(validateMagicPreset({ ...clone(MAGIC_CIRCLE_PRESETS[2]), durationMs: 300 }).ok, false); // telegraph 최소

// 카탈로그 중복/누락/sparse/접근자 원소
const dupZones = clone(FOAM_ZONES); dupZones[1] = clone(FOAM_ZONES[0]);
eq(validateCatalogs({ foamZones: dupZones, magicPresets: clone(MAGIC_CIRCLE_PRESETS) }).ok, false);
const missZones = clone(FOAM_ZONES).slice(0, 4);
eq(validateCatalogs({ foamZones: missZones, magicPresets: clone(MAGIC_CIRCLE_PRESETS) }).ok, false);
const sparse = clone(FOAM_ZONES); delete sparse[2];
eq(validateCatalogs({ foamZones: sparse, magicPresets: clone(MAGIC_CIRCLE_PRESETS) }).ok, false);
const accessorArr = clone(MAGIC_CIRCLE_PRESETS);
Object.defineProperty(accessorArr, '0', { enumerable: true, get() { getterCalls += 1; throw new Error('boom'); } });
eq(validateCatalogs({ foamZones: clone(FOAM_ZONES), magicPresets: accessorArr }).ok, false);
eq(getterCalls, 0);
const dupSkills = clone(MAGIC_CIRCLE_PRESETS); dupSkills[7] = clone(MAGIC_CIRCLE_PRESETS[0]);
eq(validateCatalogs({ foamZones: clone(FOAM_ZONES), magicPresets: dupSkills }).ok, false);
eq(validateCatalogs({ foamZones: clone(FOAM_ZONES) }).ok, false);
eq(validateCatalogs(null).ok, false);

// 거품 계획: 상한/결정성/모바일<=데스크톱
const planD = planFoamZone('shore', { quality: 'desktop', areaM2: 100, seed: 7 });
ok(planD.ok); eq(planD.value.particleCount, FOAM_ZONES[0].desktopCap); ok(planD.value.capped);
const planM = planFoamZone('shore', { quality: 'mobile', areaM2: 100, seed: 7 });
eq(planM.value.particleCount, FOAM_ZONES[0].mobileCap);
ok(planM.value.particleCount <= planD.value.particleCount);
const planA = planFoamZone('stream', { quality: 'desktop', areaM2: 10, seed: 42 });
const planB = planFoamZone('stream', { quality: 'desktop', areaM2: 10, seed: 42 });
eq(JSON.stringify(planA.value.samples), JSON.stringify(planB.value.samples)); // 결정적
const planC = planFoamZone('stream', { quality: 'desktop', areaM2: 10, seed: 43 });
ok(JSON.stringify(planA.value.samples) !== JSON.stringify(planC.value.samples));
for (const s of planA.value.samples) { ok(s.u >= 0 && s.u < 1 && s.v >= 0 && s.v < 1 && s.sizeM > 0); }
eq(planFoamZone('ocean', { quality: 'desktop', areaM2: 10, seed: 1 }).ok, false);
eq(planFoamZone('__proto__', { quality: 'desktop', areaM2: 10, seed: 1 }).ok, false);
eq(planFoamZone('shore', { quality: 'ultra', areaM2: 10, seed: 1 }).ok, false);
eq(planFoamZone('shore', { quality: 'desktop', areaM2: 1e250, seed: 1 }).ok, false);
eq(planFoamZone('shore', { quality: 'desktop', areaM2: NaN, seed: 1 }).ok, false);
eq(planFoamZone('shore', { quality: 'desktop', areaM2: 10, seed: -1 }).ok, false);
eq(planFoamZone('shore', { quality: 'desktop', areaM2: 10 }).ok, false);
const evilOpts = { quality: 'desktop', areaM2: 10 };
Object.defineProperty(evilOpts, 'seed', { enumerable: false, get() { getterCalls += 1; throw new Error('boom'); } });
eq(planFoamZone('shore', evilOpts).ok, false); eq(getterCalls, 0);

// 마법진 계획: 4모드/회전/투명도/룬
for (const p of MAGIC_CIRCLE_PRESETS) {
  const mid = planMagicCircle(p.skillId, { quality: 'desktop', elapsedMs: Math.floor(p.durationMs / 2) });
  ok(mid.ok, p.skillId); eq(mid.value.mode, p.mode); eq(mid.value.active, true);
  eq(mid.value.ringRadiiM.length, p.ringCount);
  eq(mid.value.runeAnglesRad.length, p.runeCount);
  ok(mid.value.opacity > 0 && mid.value.opacity <= p.opacity);
  const mob = planMagicCircle(p.skillId, { quality: 'mobile', elapsedMs: 0 });
  ok(mob.value.visibleRuneCount <= mid.value.visibleRuneCount);
  eq(mob.value.opacity, 0); // 시작 페이드
  const done = planMagicCircle(p.skillId, { quality: 'desktop', elapsedMs: p.durationMs + 1000 });
  eq(done.value.active, false); eq(done.value.progress, 1);
}
const tele = planMagicCircle('boss_slam', { quality: 'desktop', elapsedMs: 900 });
eq(tele.value.chargeProgress, 0.5);
eq(planMagicCircle('ember_bolt', { quality: 'desktop', elapsedMs: 450 }).value.chargeProgress, null);
eq(planMagicCircle('constructor', { quality: 'desktop', elapsedMs: 0 }).ok, false);
eq(planMagicCircle('mend', { quality: 'desktop', elapsedMs: Infinity }).ok, false);
eq(planMagicCircle('mend', { quality: 'mobile', elapsedMs: -5 }).ok, false);

// 품질 예산
const budgetD = qualityBudget({ quality: 'desktop', foamZoneIds: [...FOAM_ZONE_IDS], skillIds: [...MAGIC_SKILL_IDS] });
const budgetM = qualityBudget({ quality: 'mobile', foamZoneIds: [...FOAM_ZONE_IDS], skillIds: [...MAGIC_SKILL_IDS] });
ok(budgetD.ok && budgetM.ok);
ok(budgetM.value.foamCapTotal <= budgetD.value.foamCapTotal);
ok(budgetM.value.runeTotal <= budgetD.value.runeTotal);
eq(budgetD.value.zoneCount, 5); eq(budgetD.value.skillCount, 8);
eq(qualityBudget({ quality: 'desktop', foamZoneIds: ['shore', 'shore'], skillIds: [] }).ok, false);
eq(qualityBudget({ quality: 'desktop', foamZoneIds: ['ocean'], skillIds: [] }).ok, false);
eq(qualityBudget({ quality: 'desktop', foamZoneIds: ['__proto__'], skillIds: [] }).ok, false);
const sparseIds = ['shore']; sparseIds.length = 3;
eq(qualityBudget({ quality: 'desktop', foamZoneIds: sparseIds, skillIds: [] }).ok, false);
eq(qualityBudget({ quality: 'ultra', foamZoneIds: [], skillIds: [] }).ok, false);
ok(qualityBudget({ quality: 'mobile', foamZoneIds: [], skillIds: [] }).ok);

console.log(`PASS ${pass} checks, 0 failures (act1_shore_magic_presets_v49)`);
