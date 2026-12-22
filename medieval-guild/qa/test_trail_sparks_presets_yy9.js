// YY9 QA — trail_sparks_presets_yy9.js
import {
  TRAIL_SPARK_CATALOG, DECAL_REGISTRY, CLASS_IDS, LIMITS,
  validateEntry, validateCatalog, getEntry, listEntries, sampleFadeOpacity, planSkillFx,
} from '../src/rpg/trail_sparks_presets_yy9.js';

let pass = 0, fail = 0;
const ok = (cond, name) => { if (cond) pass++; else { fail++; console.log('FAIL', name); } };
const clone = (o) => JSON.parse(JSON.stringify(o));

// 카탈로그 기본
const cat = validateCatalog();
ok(cat.ok, 'catalog ok: ' + cat.errors.join(','));
ok(cat.count === 16, 'catalog 16 entries');
for (const c of CLASS_IDS) ok(listEntries(c).length === 4, `class ${c} 4 skills`);
ok(listEntries().length === 16, 'list all');
ok(listEntries('archer') === null, 'alias class rejected');
ok(listEntries('paladin') === null, 'paladin rejected');
ok(getEntry('warrior', 'slash')?.id === 'yy9_warrior_slash', 'getEntry');
ok(getEntry('warrior', 'nope') === null, 'getEntry missing');
ok(getEntry('constructor', 'slash') === null, 'prototype class rejected');
for (const e of TRAIL_SPARK_CATALOG) ok(validateEntry(e).ok, `entry valid ${e.id}`);

// 데칼 등록 목록 자체 검증
for (const [id, d] of Object.entries(DECAL_REGISTRY)) {
  ok(d.radiusM <= LIMITS.decalRadiusM && d.lifeSec <= LIMITS.decalLifeSec, `decal limits ${id}`);
  ok(d.opacity > 0 && d.opacity <= 1, `decal opacity ${id}`);
}

// 반례: 오염/위조 입력
const base = () => clone(TRAIL_SPARK_CATALOG[0]);
let e = base(); e.classId = 'archer'; ok(!validateEntry(e).ok, 'alias class in entry');
e = base(); e.element = 'constructor'; ok(!validateEntry(e).ok, 'prototype element');
e = base(); e.decalId = 'scorch'; ok(!validateEntry(e).ok, 'decal element mismatch (physical vs fire)');
e = base(); e.decalId = 'constructor'; ok(!validateEntry(e).ok, 'prototype decal');
e = base(); e.decalId = 'unknown_decal'; ok(!validateEntry(e).ok, 'unregistered decal');
e = base(); e.labelKo = 'Slash Trail'; ok(!validateEntry(e).ok, 'non-hangul label');
e = base(); e.labelKo = 123; ok(!validateEntry(e).ok, 'numeric label');
e = base(); e.trail.segmentsMobile = 500; ok(!validateEntry(e).ok, 'mobile segments 500');
e = base(); e.trail.segmentsMobile = e.trail.segmentsDesktop + 1; e.trail.segmentsDesktop = 16;
ok(!validateEntry(e).ok, 'trail mobile>desktop');
e = base(); e.sparks.countMobile = e.sparks.countDesktop + 1; ok(!validateEntry(e).ok, 'sparks mobile>desktop');
e = base(); e.sparks.countDesktop = 1e250; ok(!validateEntry(e).ok, 'huge spark count');
e = base(); e.trail.lengthM = Number.MAX_VALUE; ok(!validateEntry(e).ok, 'huge trail length');
e = base(); e.trail.lengthM = NaN; ok(!validateEntry(e).ok, 'NaN length');
e = base(); e.sparks.speedMps = Infinity; ok(!validateEntry(e).ok, 'Infinity speed');
e = base(); e.trail.color = 'red'; ok(!validateEntry(e).ok, 'non-hex color');
e = base(); e.trail.fadeCurve = 'bounce'; ok(!validateEntry(e).ok, 'unregistered fade');
e = base(); e.shakeTier = 'ultimate'; ok(!validateEntry(e).ok, 'ultimate tier without scale');
e = base(); e.trail.ribbonCount = 99; ok(!validateEntry(e).ok, 'ribbon cap');
ok(!validateEntry(null).ok, 'null entry');
ok(!validateEntry([]).ok, 'array entry');
ok(!validateEntry('x').ok, 'string entry');

// 던지는 getter 미실행
let getterCalls = 0;
const evil = base();
Object.defineProperty(evil, 'classId', { get() { getterCalls++; throw new Error('boom'); } });
ok(!validateEntry(evil).ok && getterCalls === 0, 'throwing getter not invoked');
const evilTrail = base();
Object.defineProperty(evilTrail.trail, 'lengthM', { get() { getterCalls++; throw new Error('boom'); } });
ok(!validateEntry(evilTrail).ok && getterCalls === 0, 'nested getter not invoked');

// 카탈로그 반례
ok(!validateCatalog([]).ok, 'empty catalog');
ok(!validateCatalog(null).ok, 'null catalog');
const sparse = [...TRAIL_SPARK_CATALOG]; delete sparse[3];
ok(!validateCatalog(sparse).ok, 'sparse catalog');
const dup = clone(TRAIL_SPARK_CATALOG); dup[1].id = dup[0].id;
ok(!validateCatalog(dup).ok, 'duplicate id');
const dupSkill = clone(TRAIL_SPARK_CATALOG); dupSkill[1].skillId = dupSkill[0].skillId;
ok(!validateCatalog(dupSkill).ok, 'duplicate class skill');
const missing = clone(TRAIL_SPARK_CATALOG).slice(0, 15);
ok(!validateCatalog(missing).ok, 'missing class skill count');
const evilCat = clone(TRAIL_SPARK_CATALOG);
Object.defineProperty(evilCat, '0', { get() { getterCalls++; throw new Error('boom'); } });
ok(!validateCatalog(evilCat).ok && getterCalls === 0, 'catalog accessor slot not invoked');

// 페이드 샘플
ok(sampleFadeOpacity('linear', 0) === 1, 'fade linear start');
ok(sampleFadeOpacity('linear', 1) === 0, 'fade linear end');
ok(sampleFadeOpacity('easeOut', 0.5) === 0.25, 'fade easeOut mid');
ok(Math.abs(sampleFadeOpacity('easeInOut', 0.5) - 0.5) < 1e-9, 'fade easeInOut mid');
ok(sampleFadeOpacity('linear', -0.1) === null, 'fade t below range');
ok(sampleFadeOpacity('linear', 1.1) === null, 'fade t above range');
ok(sampleFadeOpacity('linear', NaN) === null, 'fade t NaN');
ok(sampleFadeOpacity('bounce', 0.5) === null, 'fade unknown curve');

// planSkillFx
const p = planSkillFx('mage', 'fireball');
ok(p.ok && p.decal.id === 'scorch' && p.shakeTier === 'medium', 'plan basic');
ok(p.sparks.count === 70 && p.trail.segments === 44, 'plan desktop counts');
const pm = planSkillFx('mage', 'fireball', { mobile: true });
ok(pm.ok && pm.sparks.count === 35 && pm.trail.segments === 22, 'plan mobile counts');
const pw = planSkillFx('mage', 'fireball', { surface: 'water' });
ok(pw.ok && pw.decal.lifeSec < p.decal.lifeSec && pw.decal.opacity < p.decal.opacity, 'plan water decal decay');
const pr = planSkillFx('warrior', 'earthshatter', { reducedMotion: true });
ok(pr.ok && pr.shakeTier === 'none', 'plan reduced motion kills shake');
const pi = planSkillFx('mage', 'arcane_meteor', { intensity: 1.5 });
ok(pi.ok && pi.sparks.count <= LIMITS.sparkCountDesktop, 'plan intensity spark cap');
ok(pi.ok && pi.trail.widthM <= LIMITS.trailWidthM, 'plan intensity width cap');
ok(pi.ok && pi.decal.radiusM <= LIMITS.decalRadiusM, 'plan intensity decal cap');
ok(!planSkillFx('mage', 'fireball', { intensity: 1e250 }).ok, 'plan huge intensity');
ok(!planSkillFx('mage', 'fireball', { intensity: 0 }).ok, 'plan zero intensity');
ok(!planSkillFx('mage', 'fireball', { surface: 'lava' }).ok, 'plan unregistered surface');
ok(!planSkillFx('mage', 'fireball', { mobile: 'yes' }).ok, 'plan mobile non-boolean');
ok(!planSkillFx('archer', 'fireball').ok, 'plan alias class');
ok(!planSkillFx('mage', 'unknown').ok, 'plan unknown skill');
const evilOpt = {};
Object.defineProperty(evilOpt, 'intensity', { get() { getterCalls++; throw new Error('boom'); } });
ok(!planSkillFx('mage', 'fireball', evilOpt).ok && getterCalls === 0, 'plan options getter not invoked');
// 전 스킬 계획 가능 + 모바일 ≤ 데스크톱
for (const en of TRAIL_SPARK_CATALOG) {
  const d = planSkillFx(en.classId, en.skillId);
  const m = planSkillFx(en.classId, en.skillId, { mobile: true });
  ok(d.ok && m.ok && m.sparks.count <= d.sparks.count && m.trail.segments <= d.trail.segments,
    `plan mobile<=desktop ${en.id}`);
}

console.log(`YY9 QA: ${pass} pass, ${fail} fail`);
process.exit(fail ? 1 : 0);
