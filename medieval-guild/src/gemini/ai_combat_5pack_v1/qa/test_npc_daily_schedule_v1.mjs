import assert from 'node:assert/strict';
import {
  MODULE_ID,
  VERSION,
  getTimePhase,
  resolveNpcActivity,
  resolveVillageSnapshot,
} from '../modules/npc_daily_schedule_v1.js';

let pass = 0;
function ok(name, fn) {
  fn();
  pass += 1;
}

ok('time phase mapping and bounds', () => {
  assert.equal(MODULE_ID, 'npc_daily_schedule_v1');
  assert.equal(VERSION, '1.0.0');
  assert.equal(getTimePhase(7).phase, 'morning');
  assert.equal(getTimePhase(14).phase, 'day');
  assert.equal(getTimePhase(19).phase, 'evening');
  assert.equal(getTimePhase(23).phase, 'night');
  assert.equal(getTimePhase(24).ok, false);
  assert.equal(getTimePhase(-1).ok, false);
});

ok('routine, rain override, and siege priority', () => {
  const clear = resolveNpcActivity('blacksmith_bran', { hour: 13, weather: 'clear', alert: 'peace' });
  assert.equal(clear.source, 'routine');
  assert.equal(clear.location, 'forge_anvil');

  const rain = resolveNpcActivity('blacksmith_bran', { hour: 13, weather: 'rain', alert: 'peace' });
  assert.equal(rain.source, 'rain_override');
  assert.equal(rain.location, 'forge_canopy');

  const siege = resolveNpcActivity('blacksmith_bran', { hour: 13, weather: 'rain', alert: 'siege' });
  assert.equal(siege.source, 'siege_override');
  assert.equal(siege.location, 'west_gate_armory');
});

ok('campfire dog evening fire and rain shelter', () => {
  const ev = resolveNpcActivity('campfire_dog', { hour: 20, weather: 'clear', alert: 'peace' });
  assert.equal(ev.location, 'campfire');
  const rain = resolveNpcActivity('campfire_dog', { hour: 20, weather: 'rain', alert: 'peace' });
  assert.equal(rain.location, 'inn_porch');
  assert.equal(rain.source, 'rain_override');
});

ok('village snapshot returns all 4 NPCs frozen', () => {
  const snap = resolveVillageSnapshot({ hour: 10, weather: 'clear', alert: 'peace' });
  assert.equal(snap.ok, true);
  assert.equal(snap.count, 4);
  assert.equal(Object.isFrozen(snap), true);
  assert.equal(resolveNpcActivity('unknown', { hour: 10 }).ok, false);
});

console.log(`npc_daily_schedule_v1 QA: ${pass}/4 PASS`);
