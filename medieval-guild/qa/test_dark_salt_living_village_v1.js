import { createLivingVillage, PERF_BUDGET } from '../modules/dark_salt_living_village_v1.js';
import { readFileSync } from 'node:fs';
let pass = 0, fail = 0;
const t = (name, cond) => { if (cond) pass++; else { fail++; console.log('FAIL', name); } };
const mk = () => {
  const v = createLivingVillage({ seed: 7 });
  v.addNpc({ id: 'smith', job: 'blacksmith', traits: { sociability: 1, diligence: 3, gossip: 1, temper: 2, kindness: 1 } });
  v.addNpc({ id: 'inn', job: 'innkeeper', traits: { sociability: 3, diligence: 2, gossip: 3, temper: 0, kindness: 3 } });
  v.addNpc({ id: 'farm', job: 'farmer', traits: { sociability: 2, diligence: 2, gossip: 2, temper: 1, kindness: 2 } });
  v.addNpc({ id: 'guard', job: 'guard', traits: { sociability: 1, diligence: 3, gossip: 0, temper: 1, kindness: 1 } });
  v.addNpc({ id: 'kid', job: 'child', traits: { sociability: 3, diligence: 0, gossip: 2, temper: 0, kindness: 3 } });
  return v;
};
// 일과
let v = mk();
let r = v.tick({ tick: 0, hour: 10, playerNearIds: ['smith', 'inn', 'farm', 'guard', 'kid'] });
t('day work forge', r.intents.find(i => i.npcId === 'smith').action === 'work');
t('day work location', r.intents.find(i => i.npcId === 'farm').location === 'field');
r = v.tick({ tick: 1, hour: 23, playerNearIds: ['smith', 'guard', 'kid'] });
t('night sleep', r.intents.find(i => i.npcId === 'smith').action === 'sleep');
t('night guard patrol', r.intents.find(i => i.npcId === 'guard').action === 'patrol');
r = v.tick({ tick: 2, hour: 19, playerNearIds: ['inn', 'kid'] });
t('evening social', r.intents.find(i => i.npcId === 'inn').action === 'social');
// 날씨·사건
v = mk();
r = v.tick({ tick: 0, hour: 10, weather: 'storm', playerNearIds: ['farm', 'smith'] });
t('storm farmer shelter', r.intents.find(i => i.npcId === 'farm').action === 'shelter');
t('storm smith works indoor', r.intents.find(i => i.npcId === 'smith').action === 'work');
r = v.tick({ tick: 1, hour: 10, event: 'monster_near', playerNearIds: ['farm', 'guard'] });
t('monster farmer shelter', r.intents.find(i => i.npcId === 'farm').action === 'shelter');
t('monster guard stays', r.intents.find(i => i.npcId === 'guard').action !== 'shelter');
r = v.tick({ tick: 2, hour: 14, event: 'festival', playerNearIds: ['kid'] });
t('festival gather', r.intents[0].action === 'gather');
// 평판
v = mk();
r = v.tick({ tick: 0, hour: 12, reputation: -90, playerNearIds: ['inn', 'guard'] });
t('feared avoid', r.intents.find(i => i.npcId === 'inn').action === 'avoid_player');
t('feared guard not avoid', r.intents.find(i => i.npcId === 'guard').action !== 'avoid_player');
r = v.tick({ tick: 1, hour: 12, reputation: 90, playerNearIds: ['inn'] });
t('loved approach', r.intents[0].action === 'approach_player');
// 소문 전파 + 중복/충돌
v = mk();
t('rumor inject', v.injectRumor({ id: 'r1', topic: 'hero', valence: 1, strength: 1, sourceId: 'inn' }).ok);
t('rumor replay', v.injectRumor({ id: 'r1', topic: 'hero', valence: 1, strength: 1, sourceId: 'inn' }).replayed === true);
t('rumor conflict', v.injectRumor({ id: 'r1', topic: 'villain', valence: -1, strength: 1, sourceId: 'inn' }).ok === false);
t('rumor bad topic', v.injectRumor({ id: 'r2', topic: 'nope', valence: 0, strength: 1, sourceId: 'inn' }).ok === false);
let spread = 1;
for (let i = 0; i < 40; i++) { const rr = v.tick({ tick: i, hour: 19 }); spread = rr.rumorSpread[0].known; }
t('rumor spreads', spread > 1);
// 관계
v = mk();
for (let i = 0; i < 30; i++) v.tick({ tick: i, hour: 19 });
t('affinity grows social', v.affinityOf('inn', 'farm') > 0);
t('affinity unknown null', v.affinityOf('inn', 'nope') === null);
// 대사: 쿨다운·반복 방지·길이
v = mk();
const lines = [];
for (let i = 0; i < 200; i++) {
  const rr = v.tick({ tick: i, hour: 12, weather: 'rain', reputation: 90, playerNearIds: ['inn'] });
  const d = rr.intents[0].dialogue;
  if (d) lines.push(d.text);
}
t('dialogue produced', lines.length > 0);
t('dialogue cooldown', lines.length < 20);
t('dialogue length cap', lines.every(s => s.length <= PERF_BUDGET.maxLineChars));
t('dialogue no immediate repeat', lines.every((s, i) => i === 0 || s !== lines[i - 1]));
// 결정성
const run = () => { const x = mk(); const out = []; for (let i = 0; i < 20; i++) out.push(JSON.stringify(x.tick({ tick: i, hour: 12, playerNearIds: ['inn', 'kid'] }).intents)); return out.join(); };
t('deterministic', run() === run());
// hostile 입력
v = mk();
t('bad job', v.addNpc({ id: 'x1', job: 'paladin' }).ok === false);
t('proto id', v.addNpc({ id: '__proto__', job: 'farmer' }).ok === false);
t('dup id', v.addNpc({ id: 'inn', job: 'farmer' }).ok === false);
t('bad trait', v.addNpc({ id: 'x2', job: 'farmer', traits: { gossip: 9 } }).ok === false);
t('getter rejected', v.addNpc({ id: 'x3', job: 'farmer', get traits() { throw new Error('x'); } }).ok === false);
t('bad hour', v.tick({ tick: 0, hour: 99 }).ok === false);
t('bad weather', v.tick({ tick: 0, weather: 'lava' }).ok === false);
t('tick regression', (() => { v.tick({ tick: 5 }); return v.tick({ tick: 4 }).ok === false; })());
t('bad near id', v.tick({ tick: 6, playerNearIds: ['ghost'] }).ok === false);
// 틱 예산·성능
v = createLivingVillage({ seed: 3 });
const jobs = ['blacksmith', 'innkeeper', 'farmer', 'guard', 'merchant', 'priest', 'baker', 'hunter', 'elder', 'child'];
for (let i = 0; i < 256; i++) v.addNpc({ id: 'npc' + i, job: jobs[i % 10] });
t('npc cap', v.addNpc({ id: 'npc256', job: 'farmer' }).ok === false);
const t0 = Date.now();
let maxIntents = 0;
for (let i = 0; i < 600; i++) { const rr = v.tick({ tick: i, hour: 12 }); maxIntents = Math.max(maxIntents, rr.intents.length); }
const ms = Date.now() - t0;
t('think budget cap', maxIntents <= PERF_BUDGET.maxThinkPerTick);
t('perf 256npc 600tick < 3000ms', ms < 3000);
console.log('bench 256 NPC x600 tick:', ms, 'ms (node, not device)');
// 저장/복원 원자성
v = mk();
v.tick({ tick: 0, hour: 19 });
const snap = v.serialize();
const v2 = createLivingVillage({ seed: 7 });
t('restore ok', v2.restore(JSON.parse(JSON.stringify(snap))).ok);
t('restore stale', v2.restore(JSON.parse(JSON.stringify(snap))).ok === false);
const before = JSON.stringify(v2.serialize().npcs);
const bad = JSON.parse(JSON.stringify(snap)); bad.revision = 999; bad.npcs.push({ id: 'bad', job: 'nope', traits: {} });
t('restore bad rejected', v2.restore(bad).ok === false);
t('restore atomic unchanged', JSON.stringify(v2.serialize().npcs) === before);
// dispose
v.dispose();
t('dispose idempotent', v.dispose().ok === true);
t('after dispose fail', v.tick({ tick: 99 }).ok === false);
// 모듈 크기 예산
const bytes = readFileSync(new URL('../modules/dark_salt_living_village_v1.js', import.meta.url)).length;
t('module bytes cap', bytes <= PERF_BUDGET.moduleBytesCap);
console.log('module bytes:', bytes, '/', PERF_BUDGET.moduleBytesCap);
console.log(`QA ${pass}/${pass + fail}`);
process.exit(fail ? 1 : 0);
