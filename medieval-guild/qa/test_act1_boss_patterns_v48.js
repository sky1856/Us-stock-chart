// BBB5 QA — node medieval-guild/qa/test_act1_boss_patterns_v48.js
import { ENCOUNTERS, ENCOUNTER_IDS, ELITE_IDS, BOSS_ID, BOSS_COMPLETION_RECORD,
  validateCatalog, validateEncounter, getEncounter, listEncounters,
  phaseForHp, planPhaseTransition, planPattern, planDialogue } from '../src/rpg/act1_boss_patterns_v48.js';
let pass = 0, fail = 0;
const t = (name, cond) => { if (cond) pass++; else { fail++; console.log('FAIL', name); } };
const clone = o => JSON.parse(JSON.stringify(o));

t('catalog ok', validateCatalog().ok === true);
t('composition 1 boss 4 elites', ENCOUNTERS.length === 5 && ELITE_IDS.length === 4);
t('boss canonical id/record', BOSS_ID === 'blood_lord' && BOSS_COMPLETION_RECORD === 'boss_defeat:blood_lord');
t('boss name azgoras', getEncounter('blood_lord').nameKo === '아즈고라스');
t('list kinds', listEncounters('boss').length === 1 && listEncounters('elite').length === 4 && listEncounters('constructor').length === 0);
t('unknown encounter', getEncounter('constructor') === null && getEncounter(42) === null);
for (const e of ENCOUNTERS) t('valid ' + e.id, validateEncounter(e).ok);

// 페이즈 경계
t('phase 100', phaseForHp(BOSS_ID, 100).phase === 1);
t('phase 70 boundary', phaseForHp(BOSS_ID, 70).phase === 2);
t('phase 41', phaseForHp(BOSS_ID, 41).phase === 2);
t('phase 40 boundary', phaseForHp(BOSS_ID, 40).phase === 3);
t('phase 0', phaseForHp(BOSS_ID, 0).phase === 3);
t('phase bad hp', !phaseForHp(BOSS_ID, 101).ok && !phaseForHp(BOSS_ID, NaN).ok && !phaseForHp(BOSS_ID, 1e250).ok);
// 한 프레임 다중 경계: 순서대로 한 번씩
const tr = planPhaseTransition(BOSS_ID, 100, 10);
t('multi-cross once in order', tr.ok && tr.crossed.length === 2 && tr.crossed[0].phase === 2 && tr.crossed[1].phase === 3 && tr.crossed.every(c => c.lineKo));
t('no cross', planPhaseTransition(BOSS_ID, 90, 80).crossed.length === 0);
t('hp increase rejected', !planPhaseTransition(BOSS_ID, 50, 80).ok);

// 패턴 선택: 페이즈 풀, 직전 제외, 결정론 roll, 격노
const p1 = planPattern(BOSS_ID, { hpPct: 90 });
t('pattern phase1', p1.ok && p1.phase === 1 && p1.pattern.phase === 1 && p1.telegraph.warnSec >= 0.6);
const p2 = planPattern(BOSS_ID, { hpPct: 90, lastPatternId: p1.pattern.id, roll: 0 });
t('pattern excludes last', p2.ok && p2.pattern.id !== p1.pattern.id);
t('pattern roll deterministic', planPattern(BOSS_ID, { hpPct: 90, roll: 0.99 }).pattern.id === planPattern(BOSS_ID, { hpPct: 90, roll: 0.99 }).pattern.id);
t('pattern phase3 pool', planPattern(BOSS_ID, { hpPct: 20, roll: 0.5 }).pattern.phase === 3);
t('enrage flag', planPattern(BOSS_ID, { hpPct: 90, elapsedSec: 360 }).enraged === true && planPattern(BOSS_ID, { hpPct: 90, elapsedSec: 10 }).enraged === false);
t('pattern bad input', !planPattern(BOSS_ID, { hpPct: '90' }).ok && !planPattern(BOSS_ID, { hpPct: 90, roll: 2 }).ok && !planPattern('nope', { hpPct: 90 }).ok);

// 대사
t('dialogue intro/death', planDialogue(BOSS_ID, 'intro').ok && planDialogue(BOSS_ID, 'death', 3).ok);
t('dialogue phase line', planDialogue(BOSS_ID, 'phase', 2).lineKo.includes('제물'));
t('dialogue bad', !planDialogue(BOSS_ID, 'constructor').ok && !planDialogue(BOSS_ID, 'intro', 9).ok);

// 반례: 오염/위조 입력 fail-closed
const boss = () => clone(getEncounter(BOSS_ID));
let m = boss(); m.patterns[0].damagePct = 61; t('boss damage cap', !validateEncounter(m).ok);
m = clone(getEncounter(ELITE_IDS[0])); m.patterns[0].damagePct = 41; t('elite damage cap', !validateEncounter(m).ok);
m = boss(); m.patterns[0].telegraph.warnSec = 0.1; t('warn too short', !validateEncounter(m).ok);
m = boss(); m.patterns[0].telegraph.shape = 'spiral'; t('bad shape', !validateEncounter(m).ok);
m = boss(); m.patterns[0].telegraph.radiusM = 500; t('radius cap', !validateEncounter(m).ok);
m = boss(); m.phaseThresholds = [40, 70]; t('threshold order', !validateEncounter(m).ok);
m = boss(); m.id = 'azgoras'; t('boss id must be blood_lord', !validateEncounter(m).ok);
m = boss(); m.patterns = m.patterns.filter(p => p.phase !== 3); t('phase coverage', !validateEncounter(m).ok);
m = boss(); m.dialogues = m.dialogues.filter(d => d.trigger !== 'death'); t('dialogue coverage', !validateEncounter(m).ok);
m = boss(); m.patterns[1].id = m.patterns[0].id; t('pattern dup', !validateEncounter(m).ok);
m = boss(); m.nameKo = 123; t('numeric name', !validateEncounter(m).ok);
m = boss(); m.enrageSec = Number.MAX_VALUE; t('huge enrage', !validateEncounter(m).ok);
const sparse = boss(); sparse.patterns = new Array(3); t('sparse patterns', !validateEncounter(sparse).ok);
let getterCalls = 0;
const evil = boss(); Object.defineProperty(evil, 'patterns', { enumerable: true, get() { getterCalls++; throw new Error('boom'); } });
t('throwing getter not executed', !validateEncounter(evil).ok && getterCalls === 0);
const evil2 = { hpPct: 90 }; Object.defineProperty(evil2, 'roll', { enumerable: true, get() { getterCalls++; throw new Error('boom'); } });
t('planPattern getter not executed', !planPattern(BOSS_ID, evil2).ok && getterCalls === 0);
t('catalog dup', !validateCatalog([...ENCOUNTERS, ENCOUNTERS[0]]).ok);
t('ids unique', new Set(ENCOUNTER_IDS).size === ENCOUNTER_IDS.length);

console.log(`BBB5 QA ${pass} pass, ${fail} fail`);
process.exit(fail ? 1 : 0);
