// EEE1 QA — node medieval-guild/qa/test_act1_boss_arena_events_v48.js
import * as M from '../src/rpg/act1_boss_arena_events_v48.js';
let pass = 0, failN = 0;
const t = (name, cond) => { if (cond) pass++; else { failN++; console.log('FAIL', name); } };
const P0 = M.initialPillars();
const broken = P0.map(p => ({ id: p.id, hp: 0 }));

t('catalog ok', M.validateCatalog().ok && M.ARENA_EVENTS.length === 9);
t('phase coverage 3/3/3', M.listEvents(1).length === 3 && M.listEvents(2).length === 3 && M.listEvents(3).length === 3);
t('pillars 4', M.PILLARS.length === 4 && M.PILLAR_IDS.length === 4);
t('phaseForHp', M.phaseForHp(100) === 1 && M.phaseForHp(70) === 2 && M.phaseForHp(40) === 3 && M.phaseForHp(0) === 3);
t('phaseForHp invalid', M.phaseForHp(101) === null && M.phaseForHp('50') === null && M.phaseForHp(NaN) === null);
t('canonical alias', M.canonicalBossId('azgorath') === 'blood_lord' && M.canonicalBossId('blood_lord') === 'blood_lord' && M.canonicalBossId('constructor') === null);
t('getEvent', M.getEvent('arena_blood_pool').phase === 1 && M.getEvent('nope') === null && M.getEvent(42) === null);
// validate counterexamples
const base = { ...M.ARENA_EVENTS[0] };
t('huge damage rejected', !M.validateEvent({ ...base, damagePct: 1e250 }).ok);
t('max value rejected', !M.validateEvent({ ...base, radiusM: Number.MAX_VALUE }).ok);
t('numeric name rejected', !M.validateEvent({ ...base, nameKo: 123 }).ok);
t('english name rejected', !M.validateEvent({ ...base, nameKo: 'blood pool' }).ok);
t('prototype kind rejected', !M.validateEvent({ ...base, kind: 'constructor' }).ok);
t('summon damage rejected', !M.validateEvent({ ...M.getEvent('arena_summon_acolytes'), damagePct: 10 }).ok);
t('charge pillar needs pillars', !M.validateEvent({ ...base, pillarInteraction: 'charge_pillar', minPillarsAlive: 0 }).ok);
t('cover blocks optional pillars', M.validateEvent({ ...base, pillarInteraction: 'cover_blocks', minPillarsAlive: 0 }).ok);
t('duplicate catalog rejected', !M.validateCatalog([...M.ARENA_EVENTS.slice(0, 8), M.ARENA_EVENTS[0]]).ok);
t('sparse catalog rejected', !M.validateCatalog([M.ARENA_EVENTS[0], , ...M.ARENA_EVENTS.slice(2)]).ok);
let getterCalls = 0;
const evil = { ...base }; Object.defineProperty(evil, 'damagePct', { enumerable: true, get() { getterCalls++; throw new Error('x'); } });
t('throwing getter not run', !M.validateEvent(evil).ok && getterCalls === 0);
const evilPlan = { eventId: 'arena_blood_pool', elapsedSec: 10, pillars: P0 };
Object.defineProperty(evilPlan, 'hpPct', { enumerable: false, get() { getterCalls++; throw new Error('x'); } });
t('non-enumerable getter not run', !M.planArenaEvent(evilPlan).ok && getterCalls === 0);
// planArenaEvent
t('plan phase1 ok', M.planArenaEvent({ eventId: 'arena_blood_pool', hpPct: 90, elapsedSec: 10, pillars: P0 }).ok);
t('plan phase mismatch', !M.planArenaEvent({ eventId: 'arena_blood_rain', hpPct: 90, elapsedSec: 10, pillars: P0 }).ok);
t('plan pillars insufficient', !M.planArenaEvent({ eventId: 'arena_pillar_resonance', hpPct: 90, elapsedSec: 10, pillars: broken }).ok);
const enr = M.planArenaEvent({ eventId: 'arena_abyss_cross', hpPct: 10, elapsedSec: 100, pillars: P0 });
t('enrage damage+warn', enr.ok && enr.enrage && enr.damagePct === 50 && enr.warnSec === 1.3);
const enrTime = M.planArenaEvent({ eventId: 'arena_blood_pool', hpPct: 90, elapsedSec: 300, pillars: P0 });
t('enrage by time', enrTime.ok && enrTime.enrage && enrTime.damagePct === 28);
t('plan invalid pillars', !M.planArenaEvent({ eventId: 'arena_blood_pool', hpPct: 90, elapsedSec: 10, pillars: [{ id: 'pillar_east', hp: 1 }] }).ok);
t('plan pillar hp overflow', !M.planArenaEvent({ eventId: 'arena_blood_pool', hpPct: 90, elapsedSec: 10, pillars: P0.map(p => ({ ...p, hp: 99999 })) }).ok);
// judgeTelegraph geometry
const judge = (eventId, boss, player, facingDeg = 0, pillars = P0) => M.judgeTelegraph({ eventId, boss, player, facingDeg, pillars });
t('circle inside hit', judge('arena_blood_pool', { x: 0, y: 0 }, { x: 3, y: 0 }).hit === true);
t('circle outside miss', judge('arena_blood_pool', { x: 0, y: 0 }, { x: 9, y: 0 }).hit === false);
t('ring inner safe', judge('arena_thorn_ring', { x: 0, y: 0 }, { x: 2, y: 0 }).hit === false);
t('ring band hit', judge('arena_thorn_ring', { x: 0, y: 0 }, { x: 8, y: 0 }).hit === true);
t('cross arm hit', judge('arena_abyss_cross', { x: 0, y: 2 }, { x: 10, y: 3 }).hit === true);
t('cross diagonal miss', judge('arena_abyss_cross', { x: 0, y: 0 }, { x: 6, y: 6 }).hit === false);
t('line hit', judge('arena_seal_beam', { x: -14, y: 2 }, { x: -6, y: 2.5 }, 0).hit === true);
t('line behind miss', judge('arena_seal_beam', { x: 0, y: 0 }, { x: -6, y: 0 }, 0).hit === false);
// cover: boss west of east pillar, player behind it
const cov = judge('arena_seal_beam', { x: 0, y: 0 }, { x: 13, y: 0 }, 0);
t('pillar cover blocks', cov.inside && cov.coveredBy === 'pillar_east' && cov.hit === false && cov.damagePct === 0);
const covBroken = judge('arena_seal_beam', { x: 0, y: 0 }, { x: 13, y: 0 }, 0, broken);
t('destroyed pillar no cover', covBroken.hit === true && covBroken.coveredBy === null);
const covOff = judge('arena_blood_pool', { x: 5, y: 0 }, { x: 13, y: 0 }, 0);
t('non-cover event ignores pillar', covOff.hit === false); // outside circle radius anyway
const covOff2 = judge('arena_blood_rain', { x: 6, y: 0 }, { x: 12, y: 0 }, 0);
t('rain not covered', covOff2.hit === true && covOff2.coveredBy === null);
t('safe zone inside safe', judge('arena_final_safe_zone', { x: 0, y: 0 }, { x: 2, y: 0 }).hit === false);
t('safe zone outside hit', judge('arena_final_safe_zone', { x: 0, y: 0 }, { x: 12, y: 0 }).hit === true);
t('player outside arena rejected', !judge('arena_blood_pool', { x: 0, y: 0 }, { x: 20, y: 0 }).ok);
t('huge pos rejected', !judge('arena_blood_pool', { x: 1e250, y: 0 }, { x: 0, y: 0 }).ok);
// pillar hit
const hit1 = M.planPillarHit({ pillarId: 'pillar_east', pillars: P0, damage: 3000 });
t('pillar destroyed once', hit1.ok && hit1.destroyedNow && hit1.nextPillars.find(p => p.id === 'pillar_east').hp === 0);
const hit2 = M.planPillarHit({ pillarId: 'pillar_east', pillars: hit1.nextPillars, damage: 100 });
t('pillar rehit idempotent', hit2.ok && hit2.alreadyDestroyed && !hit2.destroyedNow);
const hit3 = M.planPillarHit({ pillarId: 'pillar_east', pillars: P0, damage: 1000 });
t('pillar partial', hit3.ok && !hit3.destroyedNow && hit3.nextPillars.find(p => p.id === 'pillar_east').hp === 2000);
t('pillar unknown rejected', !M.planPillarHit({ pillarId: 'constructor', pillars: P0, damage: 10 }).ok);
// phase transition
const tr1 = M.planPhaseTransition({ prevHpPct: 100, nextHpPct: 30, elapsedSec: 60, records: [] });
t('multi boundary once', tr1.ok && JSON.stringify(tr1.enteredPhases) === '[2,3]' && !tr1.enrage);
const tr2 = M.planPhaseTransition({ prevHpPct: 50, nextHpPct: 0, elapsedSec: 120, records: ['boss_defeat:blood_lord'] });
t('defeat without enrage', tr2.ok && tr2.defeated && !tr2.enrage && tr2.grantsRecord === null);
t('defeat without record rejected', !M.planPhaseTransition({ prevHpPct: 50, nextHpPct: 0, elapsedSec: 120, records: [] }).ok);
t('hp increase rejected', !M.planPhaseTransition({ prevHpPct: 50, nextHpPct: 80, elapsedSec: 60, records: [] }).ok);
const tr3 = M.planPhaseTransition({ prevHpPct: 20, nextHpPct: 10, elapsedSec: 100, records: [] });
t('enrage hp', tr3.ok && tr3.enrage && !tr3.defeated);
// clear
const c1 = M.planArenaClear({ bossId: 'azgorath', records: ['boss_defeat:blood_lord'], claimedReceiptIds: [] });
t('clear ok alias', c1.ok && c1.receiptId === 'arena_clear:blood_lord' && !c1.duplicate && c1.grantsRecord === null);
const c2 = M.planArenaClear({ bossId: 'blood_lord', records: ['boss_defeat:blood_lord'], claimedReceiptIds: ['arena_clear:blood_lord'] });
t('clear duplicate', c2.ok && c2.duplicate);
t('clear without record rejected', !M.planArenaClear({ bossId: 'blood_lord', records: [], claimedReceiptIds: [] }).ok);
t('clear forged boss rejected', !M.planArenaClear({ bossId: 'abyss_avatar', records: ['boss_defeat:blood_lord'], claimedReceiptIds: [] }).ok);
t('verification levels', M.VERIFICATION_LEVELS.integration === 'not-verified' && M.VERIFICATION_LEVELS.device === 'not-verified');
console.log(`EEE1 QA ${pass} pass, ${failN} fail`);
process.exit(failN ? 1 : 0);
