// CCC2 QA — act1_npc_schedules_v48 독립 검증 (node 실행)
import * as M from '../src/rpg/act1_npc_schedules_v48.js';
let pass = 0, fail = 0;
const ok = (cond, name) => { if (cond) pass++; else { fail++; console.log('FAIL', name); } };
const clone = (o) => JSON.parse(JSON.stringify(o));

// 카탈로그 기본
ok(M.validateCatalog().ok && M.validateCatalog().count === 12, 'catalog-12');
ok(M.validateCatalog().participants === 7, 'participants-7');
ok(M.SCHEDULES.every(n => M.validateSchedule(n).ok), 'each-valid');
ok(new Set(M.NPC_IDS).size === 12, 'ids-unique');
ok(M.getSchedule('npc_anselm_priest')?.role === 'priest', 'get-priest');
ok(M.getSchedule('constructor') === null && M.getSchedule(123) === null, 'get-unregistered');
ok(M.listSchedules({ pilgrim: true }).length === 7, 'list-pilgrim');
ok(M.listSchedules({ role: 'guard' }).length === 2, 'list-guard');
ok(M.listSchedules({ role: 'archer' }) === null, 'list-alias-reject');
ok(M.listSchedules({ bogus: 1 }) === null, 'list-key-reject');

// 시간대 경계
ok(M.slotForHour(5) === 'morning' && M.slotForHour(10) === 'morning', 'slot-morning');
ok(M.slotForHour(11) === 'day' && M.slotForHour(16) === 'day', 'slot-day');
ok(M.slotForHour(17) === 'evening' && M.slotForHour(21) === 'evening', 'slot-evening');
ok(M.slotForHour(22) === 'night' && M.slotForHour(4) === 'night' && M.slotForHour(0) === 'night', 'slot-night');
ok(M.slotForHour(24) === null && M.slotForHour(-1) === null && M.slotForHour(1e250) === null && M.slotForHour(12.5) === null, 'slot-invalid');

// 낮/밤 자리
const bramDay = M.planAt({ npcId: 'npc_bram_blacksmith', weekday: 1, hour: 12, minute: 0 });
ok(bramDay.ok && bramDay.location === 'forge' && bramDay.available && bramDay.activity === 'work', 'bram-day');
const bramNight = M.planAt({ npcId: 'npc_bram_blacksmith', weekday: 1, hour: 23, minute: 0 });
ok(bramNight.location === 'residence' && !bramNight.available && bramNight.activity === 'rest', 'bram-night');
ok(M.planAt({ npcId: 'npc_garrick_guard', weekday: 1, hour: 2, minute: 0 }).location === 'wall', 'guard-night-wall');
ok(!M.planAt({ npcId: 'npc_nope', weekday: 1, hour: 12, minute: 0 }).ok, 'planAt-unregistered');
ok(!M.planAt({ npcId: 'npc_bram_blacksmith', weekday: 7, hour: 12, minute: 0 }).ok, 'planAt-weekday');
ok(!M.planAt({ npcId: 'npc_bram_blacksmith', weekday: 1, hour: Number.MAX_VALUE, minute: 0 }).ok, 'planAt-huge-hour');
ok(!M.planAt({ npcId: 'npc_bram_blacksmith', weekday: 1, hour: 12 }).ok, 'planAt-keys');

// 순례 동선
const pil = M.planPilgrimage({ npcId: 'npc_anselm_priest', weekday: 0, hour: 17, minute: 0 });
ok(pil.ok && pil.active && pil.leg.from === 'chapel' && pil.leg.to === 'goddess_shrine', 'pilgrimage-priest-leg');
ok(pil.totalMinutes > 0 && pil.totalMinutes <= 60, 'pilgrimage-total');
ok(M.planPilgrimage({ npcId: 'npc_bram_blacksmith', weekday: 0, hour: 17, minute: 0 }).reason === 'non-participant', 'pilgrimage-nonparticipant');
ok(M.planPilgrimage({ npcId: 'npc_anselm_priest', weekday: 1, hour: 17, minute: 0 }).reason === 'not-pilgrimage-day', 'pilgrimage-wrong-day');
ok(M.planPilgrimage({ npcId: 'npc_anselm_priest', weekday: 0, hour: 16, minute: 59 }).reason === 'before-start', 'pilgrimage-before');
const arrived = M.planAt({ npcId: 'npc_anselm_priest', weekday: 0, hour: 18, minute: 0 });
ok(arrived.activity === 'shrine-prayer' && arrived.location === 'goddess_shrine' && arrived.available, 'pilgrimage-arrived');
const walking = M.planAt({ npcId: 'npc_mira_alchemist', weekday: 0, hour: 17, minute: 1 });
ok(walking.activity === 'pilgrimage' && !walking.available && walking.location === 'alchemy_lab' && walking.headingTo === 'market', 'pilgrimage-walking');
for (const n of M.SCHEDULES.filter(x => x.pilgrimageRoute.length)) {
  const p = M.planPilgrimage({ npcId: n.id, weekday: 0, hour: 17, minute: 0 });
  ok(p.route[0] === n.dayLocation && p.route[p.route.length - 1] === 'goddess_shrine', 'route-ends-' + n.id);
  ok(p.legs.every(l => l.minutes >= 5), 'route-leg-min-' + n.id);
}

// 대화 트리거
const dlg = M.planDialogue({ npcId: 'npc_bram_blacksmith', weekday: 1, hour: 12, minute: 0, stage: 'arrival' });
ok(dlg.ok && dlg.triggers[0].trigger === 'repair' && dlg.triggers.some(t => t.trigger === 'greet'), 'dialogue-priority');
const dlgNight = M.planDialogue({ npcId: 'npc_bram_blacksmith', weekday: 1, hour: 23, minute: 0, stage: 'arrival' });
ok(dlgNight.triggers.length === 0 && !dlgNight.available, 'dialogue-night-empty');
const dlgPil = M.planDialogue({ npcId: 'npc_mira_alchemist', weekday: 0, hour: 17, minute: 1, stage: 'arrival' });
ok(dlgPil.triggers.length === 1 && dlgPil.triggers[0].trigger === 'pilgrimage', 'dialogue-pilgrimage-only');
const dlgGuardEarly = M.planDialogue({ npcId: 'npc_garrick_guard', weekday: 1, hour: 12, minute: 0, stage: 'arrival' });
ok(!dlgGuardEarly.triggers.some(t => t.trigger === 'night_warning'), 'dialogue-stage-gate');
const dlgGuardLate = M.planDialogue({ npcId: 'npc_garrick_guard', weekday: 1, hour: 12, minute: 0, stage: 'catacombs' });
ok(dlgGuardLate.triggers[0].trigger === 'night_warning', 'dialogue-stage-open');
ok(!M.planDialogue({ npcId: 'npc_bram_blacksmith', weekday: 1, hour: 12, minute: 0, stage: 'constructor' }).ok, 'dialogue-stage-proto');

// 마을 전체 배치
const townDay = M.planTownAt({ weekday: 1, hour: 12, minute: 0 });
ok(townDay.ok && townDay.placements.length === 12, 'town-12');
ok(Object.values(townDay.byLocation).reduce((a, b) => a + b, 0) === 12, 'town-count-sum');
ok(townDay.placements.every(p => p.available), 'town-day-available');
const townNight = M.planTownAt({ weekday: 1, hour: 3, minute: 0 });
ok(townNight.placements.every(p => !p.available), 'town-night-unavailable');
ok(!M.planTownAt({ weekday: 1, hour: 12, minute: 60 }).ok, 'town-minute-invalid');

// 위조/오염 입력 반례
const bad1 = clone(M.SCHEDULES[0]); bad1.dayLocation = 'constructor';
ok(!M.validateSchedule(bad1).ok, 'bad-location-proto');
const bad2 = clone(M.SCHEDULES[7]); bad2.pilgrimageRoute = ['chapel', 'plaza'];
ok(!M.validateSchedule(bad2).ok, 'bad-route-end');
const bad3 = clone(M.SCHEDULES[0]); bad3.triggers.push({ trigger: 'pilgrimage', priority: 10, cooldownMin: 0, stage: 'any' });
ok(!M.validateSchedule(bad3).ok, 'bad-pilgrimage-trigger-nonparticipant');
const bad4 = clone(M.SCHEDULES[0]); bad4.triggers[0].trigger = 'heal';
ok(!M.validateSchedule(bad4).ok, 'bad-trigger-role');
const bad5 = clone(M.SCHEDULES[0]); bad5.nameKo = 'Bram123';
ok(!M.validateSchedule(bad5).ok, 'bad-name');
const bad6 = clone(M.SCHEDULES[1]); bad6.pilgrimageRoute = ['alchemy_lab', 'goddess_shrine'];
ok(!M.validateSchedule(bad6).ok, 'bad-route-leg-too-long');
const bad7 = clone(M.SCHEDULES); bad7[1].id = bad7[0].id;
ok(!M.validateCatalog(bad7).ok, 'bad-dup-id');
const sparse = clone(M.SCHEDULES); delete sparse[3];
ok(!M.validateCatalog(sparse).ok, 'bad-sparse');
let getterCalls = 0;
const evil = clone(M.SCHEDULES[0]);
Object.defineProperty(evil, 'role', { enumerable: true, get() { getterCalls++; throw new Error('boom'); } });
ok(!M.validateSchedule(evil).ok && getterCalls === 0, 'getter-not-run');
const evilInput = { npcId: 'npc_bram_blacksmith', weekday: 1, minute: 0 };
Object.defineProperty(evilInput, 'hour', { enumerable: true, get() { getterCalls++; throw new Error('boom'); } });
ok(!M.planAt(evilInput).ok && getterCalls === 0, 'input-getter-not-run');
const bad8 = clone(M.SCHEDULES[0]); bad8.triggers[0].priority = 1e250;
ok(!M.validateSchedule(bad8).ok, 'bad-priority-huge');

console.log(`QA ${pass} pass, ${fail} fail`);
if (fail) process.exit(1);
