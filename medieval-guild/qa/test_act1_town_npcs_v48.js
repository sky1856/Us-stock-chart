import assert from 'node:assert/strict';
import { NPCS, NPC_IDS, ROLES, validateNpc, validateCatalog, getNpc, listNpcs, planRoutine, planInteract } from '../src/rpg/act1_town_npcs_v48.js';
let n = 0; const t = (name, fn) => { fn(); n++; };
t('catalog 12 ok + required roles', () => {
  assert.equal(validateCatalog().ok, true); assert.equal(NPCS.length, 12);
  for (const r of ['blacksmith', 'alchemist', 'merchant', 'guard', 'innkeeper', 'resident'])
    assert.ok(NPCS.some(x => x.role === r), r);
  assert.equal(listNpcs({ role: 'merchant' }).length, 2);
  assert.equal(listNpcs({ role: 'guard' }).length, 2);
});
t('unique ids/names/lines, each valid', () => {
  assert.equal(new Set(NPC_IDS).size, 12);
  assert.equal(new Set(NPCS.map(x => x.nameKo)).size, 12);
  const texts = NPCS.flatMap(x => x.lines.map(l => l.textKo));
  assert.equal(new Set(texts).size, 48);
  NPCS.forEach(x => assert.equal(validateNpc(x).ok, true, x.id));
});
t('routine cover + night off-duty + day at home', () => {
  for (const x of NPCS) {
    assert.equal(x.routine.length, 4);
    const night = planRoutine({ npcId: x.id, slot: 'night' });
    assert.equal(night.available, false); assert.deepEqual(night.services, []);
    const day = planRoutine({ npcId: x.id, slot: 'day' });
    assert.equal(day.available, true); assert.equal(day.location, x.homeLocation);
    assert.deepEqual(day.services, [...x.services]);
  }
});
t('get/list unregistered + prototype', () => {
  assert.equal(getNpc('npc_bram_blacksmith').nameKo, '브람');
  assert.equal(getNpc('constructor'), null); assert.equal(getNpc('__proto__'), null);
  assert.equal(getNpc(123), null);
  assert.equal(listNpcs({ role: 'fly' }), null);
  assert.equal(listNpcs({ location: 'moon' }), null);
  assert.equal(listNpcs({ role: 'merchant', extra: 1 }), null);
  assert.equal(listNpcs().length, 12);
});
t('npc counterexamples', () => {
  const b = NPCS[0];
  assert.equal(validateNpc({ ...b, role: 'paladin' }).ok, false);
  assert.equal(validateNpc({ ...b, nameKo: 123 }).ok, false);
  assert.equal(validateNpc({ ...b, nameKo: 'Bram' }).ok, false);
  assert.equal(validateNpc({ ...b, services: ['heal'] }).ok, false); // 역할-서비스 불일치
  assert.equal(validateNpc({ ...b, services: ['fly'] }).ok, false);
  assert.equal(validateNpc({ ...b, services: ['repair', 'repair'] }).ok, false);
  assert.equal(validateNpc({ ...b, homeLocation: 'moon' }).ok, false);
  assert.equal(validateNpc({ ...b, routine: b.routine.slice(0, 3) }).ok, false);
  const nightOn = b.routine.map(r => r.slot === 'night' ? { ...r, available: true } : r);
  assert.equal(validateNpc({ ...b, routine: nightOn }).ok, false);
  const dupSlot = b.routine.map(r => r.slot === 'night' ? { ...r, slot: 'day' } : r);
  assert.equal(validateNpc({ ...b, routine: dupSlot }).ok, false);
  assert.equal(validateNpc({ ...b, lines: b.lines.slice(0, 3) }).ok, false);
  const engLine = b.lines.map((l, i) => i === 0 ? { ...l, textKo: 'Hello there traveler' } : l);
  assert.equal(validateNpc({ ...b, lines: engLine }).ok, false);
  const dupLine = b.lines.map((l, i) => i === 1 ? { ...l, textKo: b.lines[0].textKo } : l);
  assert.equal(validateNpc({ ...b, lines: dupLine }).ok, false);
  assert.equal(validateNpc({ ...b, extra: 1 }).ok, false);
});
t('catalog counterexamples', () => {
  assert.equal(validateCatalog(NPCS.slice(0, 11)).ok, false);
  assert.equal(validateCatalog([...NPCS.slice(0, 11), NPCS[0]]).ok, false);
  const noInn = NPCS.map(x => x.role === 'innkeeper' ? { ...x, role: 'resident', services: ['gather_info'] } : x);
  assert.equal(validateCatalog(noInn).ok, false);
});
t('interact plan stage line + seen fallback + repeat', () => {
  const p = planInteract({ npcId: 'npc_bram_blacksmith', slot: 'day', stage: 'catacombs', seenLineKeys: [] });
  assert.equal(p.ok, true); assert.equal(p.available, true);
  assert.equal(p.line.stage, 'catacombs'); assert.equal(p.repeated, false);
  assert.deepEqual(p.services, ['repair', 'enhance', 'sell']);
  const fb = planInteract({ npcId: 'npc_bram_blacksmith', slot: 'day', stage: 'catacombs', seenLineKeys: ['npc_bram_blacksmith:catacombs'] });
  assert.equal(fb.line.stage, 'wasteland'); assert.equal(fb.repeated, false);
  const all = ['arrival', 'wasteland', 'catacombs'].map(s => `npc_bram_blacksmith:${s}`);
  const rep = planInteract({ npcId: 'npc_bram_blacksmith', slot: 'day', stage: 'catacombs', seenLineKeys: all });
  assert.equal(rep.line.stage, 'catacombs'); assert.equal(rep.repeated, true);
});
t('interact off-duty + invalid inputs', () => {
  const off = planInteract({ npcId: 'npc_rosa_innkeeper', slot: 'night', stage: 'arrival', seenLineKeys: [] });
  assert.equal(off.ok, true); assert.equal(off.available, false); assert.equal(off.line, null);
  assert.equal(planInteract({ npcId: 'constructor', slot: 'day', stage: 'arrival', seenLineKeys: [] }).ok, false);
  assert.equal(planInteract({ npcId: 'npc_bram_blacksmith', slot: 'dawn', stage: 'arrival', seenLineKeys: [] }).ok, false);
  assert.equal(planInteract({ npcId: 'npc_bram_blacksmith', slot: 'day', stage: 'act2', seenLineKeys: [] }).ok, false);
  assert.equal(planInteract({ npcId: 'npc_bram_blacksmith', slot: 'day', stage: 'arrival', seenLineKeys: ['npc_fake:arrival'] }).ok, false);
  assert.equal(planInteract({ npcId: 'npc_bram_blacksmith', slot: 'day', stage: 'arrival', seenLineKeys: ['npc_bram_blacksmith:arrival', 'npc_bram_blacksmith:arrival'] }).ok, false);
  assert.equal(planInteract({ npcId: 'npc_bram_blacksmith', slot: 'day', stage: 'arrival', seenLineKeys: [123] }).ok, false);
  assert.equal(planRoutine({ npcId: 'npc_bram_blacksmith', slot: 'constructor' }).ok, false);
});
t('getter/sparse/huge fail-closed, getter not executed', () => {
  let calls = 0;
  const evil = { npcId: 'npc_bram_blacksmith', slot: 'day', stage: 'arrival' };
  Object.defineProperty(evil, 'seenLineKeys', { enumerable: true, get() { calls++; throw new Error('boom'); } });
  assert.equal(planInteract(evil).ok, false); assert.equal(calls, 0);
  const sparse = []; sparse.length = 3;
  assert.equal(planInteract({ npcId: 'npc_bram_blacksmith', slot: 'day', stage: 'arrival', seenLineKeys: sparse }).ok, false);
  assert.equal(validateNpc({ ...NPCS[0], nameKo: '가'.repeat(1e6) }).ok, false);
  const evilNpc = { ...NPCS[0] };
  Object.defineProperty(evilNpc, 'role', { enumerable: true, get() { calls++; throw new Error('boom'); } });
  assert.equal(validateNpc(evilNpc).ok, false); assert.equal(calls, 0);
});
console.log(`BBB2 QA ${n} pass, 0 fail`);
