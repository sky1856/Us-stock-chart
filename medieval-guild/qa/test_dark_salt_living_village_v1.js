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
// ── 닷 HOLD 8156241979 ──
// 1) think 상한 16 강제 + 근접 우선 + 라운드로빈 최대 대기
{
  const jobs = ['blacksmith', 'innkeeper', 'farmer', 'guard', 'merchant', 'priest', 'baker', 'hunter', 'elder', 'child'];
  let w = createLivingVillage({ seed: 1, maxThinkPerTick: 64 });
  for (let i = 0; i < 256; i++) w.addNpc({ id: 'n' + i, job: jobs[i % 10] });
  let rr = w.tick({ tick: 0, hour: 12, playerNearIds: Array.from({ length: 256 }, (_, i) => 'n' + i) });
  t('H1 maxThink 64 clamped to 16', rr.intents.length === 16 && rr.thinkBudget === 16);
  t('H1 wait bound 256/8=32', rr.waitBoundTicks === 32 && PERF_BUDGET.maxWaitTicks === 32);
  // 근접 32명이 고정돼도 전원 think, 최대 간격이 상한 안
  w = createLivingVillage({ seed: 1 });
  for (let i = 0; i < 64; i++) w.addNpc({ id: 'n' + i, job: jobs[i % 10] });
  const lastSeen = new Map(); let maxGap = 0; const counts = new Map();
  for (let tick = 0; tick < 200; tick++) {
    rr = w.tick({ tick, hour: 12, playerNearIds: Array.from({ length: 32 }, (_, i) => 'n' + i) });
    for (const i of rr.intents) {
      if (lastSeen.has(i.npcId)) maxGap = Math.max(maxGap, tick - lastSeen.get(i.npcId));
      lastSeen.set(i.npcId, tick); counts.set(i.npcId, (counts.get(i.npcId) || 0) + 1);
    }
  }
  t('H1 no starvation 64npc near32', lastSeen.size === 64);
  t('H1 max think gap within bound', maxGap <= 8);
  const nearAvg = [...counts].filter(([id]) => +id.slice(1) < 32).reduce((a, [, c]) => a + c, 0) / 32;
  const farAvg = [...counts].filter(([id]) => +id.slice(1) >= 32).reduce((a, [, c]) => a + c, 0) / 32;
  t('H1 near thinks more often', nearAvg > farAvg);
  // 예산 1에서도 라운드로빈 전원 순회
  w = createLivingVillage({ seed: 1, maxThinkPerTick: 1 });
  for (let i = 0; i < 8; i++) w.addNpc({ id: 's' + i, job: 'farmer' });
  const seen1 = new Set();
  for (let tick = 0; tick < 8; tick++) w.tick({ tick, hour: 12, playerNearIds: ['s0'] }).intents.forEach((i) => seen1.add(i.npcId));
  t('H1 budget1 round robin all', seen1.size === 8);
  t('H1 bad opts getter', createLivingVillage({ get seed() { throw new Error('x'); } }).ok === false);
  t('H1 bad opts seed type', createLivingVillage({ seed: 'x' }).ok === false);
}
// 2) 동일 tick replay 무부작용 / 변형 conflict / restore 동일 tick 차단
{
  let w = mk();
  w.injectRumor({ id: 'r1', topic: 'hero', valence: 1, strength: 1, sourceId: 'inn' });
  const first = w.tick({ tick: 5, hour: 19, playerNearIds: ['inn', 'kid'] });
  const state1 = JSON.stringify(w.serialize());
  const replay = w.tick({ tick: 5, hour: 19, weather: 'clear', event: 'none', reputation: 0, playerNearIds: ['kid', 'inn', 'inn'] });
  t('H2 replay ok replayed', replay.ok && replay.replayed === true && first.replayed === false);
  t('H2 replay same intents', JSON.stringify(replay.intents) === JSON.stringify(first.intents));
  t('H2 replay no side effect', JSON.stringify(w.serialize()) === state1);
  t('H2 mutated tick conflict', w.tick({ tick: 5, hour: 10 }).reason === 'TICK_CONFLICT');
  t('H2 conflict no side effect', JSON.stringify(w.serialize()) === state1);
  w.addNpc({ id: 'extra', job: 'baker' });
  t('H2 replay after mutation conflict', w.tick({ tick: 5, hour: 19, playerNearIds: ['inn', 'kid'] }).ok === false);
  const snap = JSON.parse(JSON.stringify(w.serialize()));
  const w2 = createLivingVillage({ seed: 999 });
  t('H2 restore ok', w2.restore(snap).ok);
  t('H2 restore same tick blocked', w2.tick({ tick: 5, hour: 19 }).reason === 'TICK_REPLAY_AFTER_RESTORE');
  t('H2 restore next tick ok', w2.tick({ tick: 6, hour: 19 }).ok);
  t('H2 hostile tick getter array', (() => { const a = ['inn']; Object.defineProperty(a, '0', { get() { throw new Error('x'); } }); return w.tick({ tick: 7, playerNearIds: a }).ok === false; })());
}
// 3) 화재/괴물 대피 > 평판·교류, 위치 ID 계약
{
  let w = createLivingVillage({ seed: 7, destinations: ['player_camp'] });
  w.addNpc({ id: 'inn', job: 'innkeeper', traits: { sociability: 3, diligence: 0, gossip: 3, temper: 0, kindness: 3 } });
  w.addNpc({ id: 'smith', job: 'blacksmith', traits: { sociability: 3, diligence: 3, gossip: 3, temper: 0, kindness: 3 } });
  w.addNpc({ id: 'guard', job: 'guard', traits: { sociability: 3, diligence: 3, gossip: 0, temper: 0, kindness: 3 } });
  let rr = w.tick({ tick: 0, hour: 19, event: 'fire', reputation: 90, playerNearIds: ['inn', 'smith'], playerLocation: 'player_camp' });
  t('H3 fire flee beats approach', rr.intents.find((i) => i.npcId === 'inn').action === 'flee');
  t('H3 fire help beats social', rr.intents.find((i) => i.npcId === 'smith').action === 'help_fire');
  t('H3 fire dialogue event only', rr.intents.every((i) => !i.dialogue || i.dialogue.kind === 'event'));
  rr = w.tick({ tick: 1, hour: 19, event: 'monster_near', reputation: 90, playerNearIds: ['inn', 'guard'], playerLocation: 'square' });
  t('H3 monster shelter beats approach', rr.intents.find((i) => i.npcId === 'inn').action === 'shelter');
  t('H3 monster guard defend gate', rr.intents.find((i) => i.npcId === 'guard').action === 'defend' && rr.intents.find((i) => i.npcId === 'guard').location === 'gate');
  rr = w.tick({ tick: 2, hour: 12, reputation: 90, playerNearIds: ['inn'], playerLocation: 'player_camp' });
  t('H3 approach host destination', rr.intents[0].action === 'approach_player' && rr.intents[0].location === 'player_camp');
  t('H3 playerLocation object rejected', w.tick({ tick: 3, hour: 12, reputation: 90, playerNearIds: ['inn'], playerLocation: { x: 3 } }).reason === 'BAD_PLAYER_LOCATION');
  t('H3 playerLocation unknown rejected', w.tick({ tick: 3, hour: 12, playerLocation: 'nowhere' }).ok === false);
  t('H3 talk target ghost rejected', w.tick({ tick: 3, hour: 12, talkTargetId: 'ghost' }).ok === false);
  t('H3 destination dup/fixed rejected', createLivingVillage({ destinations: ['square'] }).ok === false && createLivingVillage({ destinations: ['a_camp', 'a_camp'] }).ok === false);
  t('H3 intent locations are strings', rr.intents.every((i) => typeof i.location === 'string'));
}
// 4) restore 완전 검증·원자성·action/seed/설정 보존·비정상 입력 fail-closed
{
  let w = createLivingVillage({ seed: 99, maxThinkPerTick: 4, destinations: ['player_camp'] });
  w.addNpc({ id: 'a', job: 'innkeeper', traits: { sociability: 3, diligence: 2, gossip: 3, temper: 0, kindness: 3 } });
  w.addNpc({ id: 'b', job: 'farmer', traits: { sociability: 3, diligence: 2, gossip: 3, temper: 0, kindness: 3 } });
  w.injectRumor({ id: 'r1', topic: 'hero', valence: 1, strength: 1, sourceId: 'a' });
  w.tick({ tick: 0, hour: 19, playerNearIds: ['a', 'b'] });
  const snap = JSON.parse(JSON.stringify(w.serialize()));
  const w2 = createLivingVillage({ seed: 1, maxThinkPerTick: 16 });
  t('H4 restore ok', w2.restore(JSON.parse(JSON.stringify(snap))).ok);
  const after = w2.serialize();
  t('H4 seed/settings preserved', after.seed === 99 && after.maxThinkPerTick === 4 && JSON.stringify(after.destinations) === '["player_camp"]');
  t('H4 action preserved', after.npcs.find((n) => n.id === 'a').action === 'social');
  t('H4 state preserved except revision', JSON.stringify({ ...after, revision: snap.revision }) === JSON.stringify(snap));
  const forged = [
    ['home object', (s) => { s.npcs[0].home = {}; }],
    ['location unknown', (s) => { s.npcs[0].location = 'nowhere'; }],
    ['action/location mismatch', (s) => { s.npcs[0].action = 'sleep'; }],
    ['mood string', (s) => { s.npcs[0].mood = 'x'; }],
    ['mood float', (s) => { s.npcs[0].mood = 1.5; }],
    ['traits extra', (s) => { s.npcs[0].traits.luck = 1; }],
    ['traits missing', (s) => { delete s.npcs[0].traits.gossip; }],
    ['npc extra key', (s) => { s.npcs[0].evil = 1; }],
    ['top extra key', (s) => { s.evil = 1; }],
    ['verified forged', (s) => { s.verified = true; }],
    ['lastTick string', (s) => { s.lastTick = '0'; }],
    ['seed string', (s) => { s.seed = '99'; }],
    ['maxThink 64 in snap', (s) => { s.maxThinkPerTick = 64; }],
    ['destinations dup', (s) => { s.destinations = ['player_camp', 'player_camp']; }],
    ['relation reversed dup', (s) => { s.relations = [['a|b', 5], ['b|a', 9]]; }],
    ['relation self', (s) => { s.relations = [['a|a', 5]]; }],
    ['relation float', (s) => { s.relations = [['a|b', 1.5]]; }],
    ['rumor dup known', (s) => { s.rumors[0].knownBy = ['a', 'a']; }],
    ['rumor source not knower', (s) => { s.rumors[0].knownBy = ['b']; }],
    ['rumor canonical forged', (s) => { s.rumors[0].canonical = 'forged'; }],
    ['rumor strength zero', (s) => { s.rumors[0].strength = 0; }],
    ['rumor strength above original', (s) => { s.rumors[0].strength = 1; s.rumors[0].canonical = 'r1|hero|1|0.5|a'; }],
    ['ledger overlap active', (s) => { s.rumorLedger = [['r1', 'r1|hero|1|1|a']]; }],
    ['ledger canonical forged', (s) => { s.rumorLedger = [['x1', 'x1|hero|9|1|a']]; }],
    ['line forged', (s) => { s.npcs[0].lastLineId = 'job:forged'; }],
    ['cooldown mismatch', (s) => { s.npcs[0].lastLineId = null; }],
    ['thinkSeq forged', (s) => { s.npcs[0].lastThinkSeq = 9999; }],
    ['enqueue dup', (s) => { s.npcs[1].enqueueSeq = s.npcs[0].enqueueSeq; }],
    ['revision huge', (s) => { s.revision = Number.MAX_SAFE_INTEGER; }],
  ];
  for (const [name, mut] of forged) {
    const s = JSON.parse(JSON.stringify(snap)); s.revision = 999; mut(s);
    const target = createLivingVillage({ seed: 1 });
    target.addNpc({ id: 'keep', job: 'baker' });
    const beforeState = JSON.stringify(target.serialize());
    let res; let threw = false;
    try { res = target.restore(s); } catch { threw = true; }
    t('H4 forged rejected: ' + name, !threw && res.ok === false && JSON.stringify(target.serialize()) === beforeState);
  }
  // nested getter / proxy throw
  {
    const s = JSON.parse(JSON.stringify(snap)); s.revision = 999;
    Object.defineProperty(s.npcs[0], 'traits', { get() { throw new Error('boom'); } });
    let threw = false; let res;
    try { res = createLivingVillage({ seed: 1 }).restore(s); } catch { threw = true; }
    t('H4 nested getter fail-closed', !threw && res.ok === false);
    const s2 = JSON.parse(JSON.stringify(snap)); s2.revision = 999;
    s2.npcs = [new Proxy(s2.npcs[0], { ownKeys() { throw new Error('proxy'); } })];
    threw = false;
    try { res = createLivingVillage({ seed: 1 }).restore(s2); } catch { threw = true; }
    t('H4 proxy trap fail-closed', !threw && res.ok === false);
    const s3 = JSON.parse(JSON.stringify(snap)); s3.revision = 999;
    Object.defineProperty(s3, 'npcs', { get() { throw new Error('boom'); } });
    threw = false;
    try { res = createLivingVillage({ seed: 1 }).restore(s3); } catch { threw = true; }
    t('H4 top getter fail-closed', !threw && res.ok === false);
  }
  // approach at another npc home survives serialize/restore
  {
    const w3 = createLivingVillage({ seed: 7 });
    w3.addNpc({ id: 'a', job: 'innkeeper', traits: { sociability: 3, diligence: 2, gossip: 3, temper: 0, kindness: 3 } });
    w3.addNpc({ id: 'b', job: 'farmer' });
    w3.tick({ tick: 0, hour: 12, reputation: 90, playerNearIds: ['a'], playerLocation: 'home_b' });
    const s = JSON.parse(JSON.stringify(w3.serialize()));
    t('H4 approach other home restore', createLivingVillage({ seed: 1 }).restore(s).ok);
  }
}
// 5) 소문 만료·ledger·strength0 전파 중지·최악 케이스 예산
{
  let w = mk();
  w.injectRumor({ id: 'r1', topic: 'hero', valence: 1, strength: 0.01, sourceId: 'inn' });
  let rr = w.tick({ tick: 0, hour: 19 });
  t('H5 expired rumor removed', rr.rumorSpread.length === 0 && rr.expiredRumors === 1);
  const re = w.injectRumor({ id: 'r1', topic: 'hero', valence: 1, strength: 0.01, sourceId: 'inn' });
  t('H5 ledger blocks resurrection', re.ok && re.replayed === true && re.expired === true);
  t('H5 ledger conflict', w.injectRumor({ id: 'r1', topic: 'villain', valence: -1, strength: 1, sourceId: 'inn' }).ok === false);
  // cap을 죽은 소문이 막지 않는다
  w = createLivingVillage({ seed: 7 }); w.addNpc({ id: 'a', job: 'innkeeper' });
  for (let i = 0; i < 64; i++) w.injectRumor({ id: 'r' + i, topic: 'hero', valence: 1, strength: 0.01, sourceId: 'a' });
  w.tick({ tick: 0, hour: 12 });
  t('H5 expired frees cap', w.injectRumor({ id: 'new1', topic: 'hero', valence: 1, strength: 1, sourceId: 'a' }).ok);
  // 큰 tick 점프는 경과만큼 감쇠해 만료
  w = mk();
  w.injectRumor({ id: 'r1', topic: 'hero', valence: 1, strength: 1, sourceId: 'inn' });
  w.tick({ tick: 0, hour: 19 });
  rr = w.tick({ tick: 500, hour: 19 });
  t('H5 long gap expires no spread', rr.rumorSpread.length === 0);
  // ledger bounded: 576개 만료시켜도 512 이하, 최근은 차단·가장 오래된 것은 evict
  w = createLivingVillage({ seed: 7 }); w.addNpc({ id: 'a', job: 'innkeeper' });
  let tick = 0;
  for (let batch = 0; batch < 9; batch++) {
    for (let i = 0; i < 64; i++) w.injectRumor({ id: 'b' + batch + 'r' + i, topic: 'hero', valence: 1, strength: 0.01, sourceId: 'a' });
    w.tick({ tick: tick++, hour: 12 });
  }
  t('H5 ledger bounded 512', w.serialize().rumorLedger.length === PERF_BUDGET.maxRumorLedger);
  t('H5 ledger recent blocked', w.injectRumor({ id: 'b8r63', topic: 'hero', valence: 1, strength: 0.01, sourceId: 'a' }).expired === true);
  t('H5 ledger oldest evicted reusable', w.injectRumor({ id: 'b0r0', topic: 'hero', valence: 1, strength: 0.01, sourceId: 'a' }).replayed === false);
  // 밀집 + 소문 동시 최악 케이스: 예산 상한 + 벤치
  const jobs = ['blacksmith', 'innkeeper', 'farmer', 'guard', 'merchant', 'priest', 'baker', 'hunter', 'elder', 'child'];
  w = createLivingVillage({ seed: 3 });
  for (let i = 0; i < 256; i++) w.addNpc({ id: 'npc' + i, job: jobs[i % 10], traits: { sociability: 3, diligence: 2, gossip: 3, temper: 0, kindness: 3 } });
  let maxPairs = 0; let maxChecks = 0;
  const t0 = Date.now();
  for (let tick2 = 0; tick2 < 600; tick2++) {
    if (tick2 % 90 === 0) for (let i = 0; i < 64; i++) w.injectRumor({ id: 'w' + tick2 + 'r' + i, topic: 'hero', valence: 1, strength: 1, sourceId: 'npc' + i });
    rr = w.tick({ tick: tick2, hour: 19 });
    maxPairs = Math.max(maxPairs, rr.relationPairs);
    maxChecks = Math.max(maxChecks, rr.rumorChecks);
  }
  const ms = Date.now() - t0;
  t('H5 relation pairs budget', maxPairs <= PERF_BUDGET.maxRelationPairsPerTick);
  t('H5 rumor checks budget', maxChecks <= PERF_BUDGET.maxRumorChecksPerTick);
  t('H5 worst-case bench < 3000ms', ms < 3000);
  console.log('bench worst dense+rumors 256 NPC x600 tick:', ms, 'ms maxPairs', maxPairs, 'maxRumorChecks', maxChecks, '(node, not device)');
}

// 닷 HOLD 8158521701: descriptor Proxy trap 동기 재진입 fence (4개 반례 + 형제 경로)
{
  const ownKeysTrap = (obj, fn) => new Proxy(obj, { ownKeys(t2) { fn(); return Reflect.ownKeys(t2); } });
  // 1) addNpc ownKeys dispose: ok 금지, 폐기 객체 재생성 금지
  let w = createLivingVillage({ seed: 1 });
  let rr = w.addNpc(ownKeysTrap({ id: 'a', job: 'farmer' }, () => w.dispose()));
  t('R1 addNpc ownKeys dispose rejected', rr.ok === false && rr.reason === 'DISPOSED' && w.size === 0);
  t('R1 disposed stays disposed', w.addNpc({ id: 'b', job: 'guard' }).ok === false && w.size === 0);
  // 2) tick ownKeys dispose
  w = createLivingVillage({ seed: 1 }); w.addNpc({ id: 'a', job: 'farmer' });
  rr = w.tick(ownKeysTrap({ tick: 0, hour: 12 }, () => w.dispose()));
  t('R2 tick ownKeys dispose rejected', rr.ok === false && rr.reason === 'DISPOSED' && w.size === 0);
  // 3) restore ownKeys dispose
  w = createLivingVillage({ seed: 1 }); w.addNpc({ id: 'a', job: 'farmer' }); w.addNpc({ id: 'b', job: 'guard' });
  const snap3 = JSON.parse(JSON.stringify(w.serialize()));
  rr = w.restore(ownKeysTrap(snap3, () => w.dispose()));
  t('R3 restore ownKeys dispose rejected', rr.ok === false && rr.reason === 'DISPOSED' && w.size === 0);
  // 4) restore 중 nested NPC ownKeys addNpc+tick99: 중첩 거부, 외곽 snapshot 그대로 (size/lastTick/revision 역행 없음)
  w = createLivingVillage({ seed: 1 }); w.addNpc({ id: 'a', job: 'farmer' }); w.addNpc({ id: 'b', job: 'guard' });
  w.tick({ tick: 5, hour: 12 });
  const snap4 = JSON.parse(JSON.stringify(w.serialize()));
  const revBefore = w.serialize().revision;
  let nestedAdd; let nestedTick; let nestedRumor; let nestedRestore; let nestedSerialize;
  snap4.npcs[0] = ownKeysTrap(snap4.npcs[0], () => {
    nestedAdd = w.addNpc({ id: 'new', job: 'elder' });
    nestedTick = w.tick({ tick: 99, hour: 12 });
    nestedRumor = w.injectRumor({ id: 'rx', topic: 'hero', valence: 1, strength: 1, sourceId: 'a' });
    nestedRestore = w.restore(snap4);
    nestedSerialize = w.serialize();
  });
  rr = w.restore(snap4);
  t('R4 nested mutators REENTRANT', [nestedAdd, nestedTick, nestedRumor, nestedRestore, nestedSerialize].every((x) => x && x.ok === false && x.reason === 'REENTRANT'));
  t('R4 outer restore intact', rr.ok === true && w.size === 2 && w.serialize().lastTick === 5 && w.serialize().revision === revBefore + 1);
  // 형제: injectRumor ownKeys dispose
  w = createLivingVillage({ seed: 1 }); w.addNpc({ id: 'a', job: 'farmer' });
  rr = w.injectRumor(ownKeysTrap({ id: 'r1', topic: 'hero', valence: 1, strength: 1, sourceId: 'a' }, () => w.dispose()));
  t('R5 injectRumor ownKeys dispose rejected', rr.ok === false && w.size === 0);
  // 형제: addNpc traits nested proxy dispose
  w = createLivingVillage({ seed: 1 });
  rr = w.addNpc({ id: 'a', job: 'farmer', traits: ownKeysTrap({ sociability: 1 }, () => w.dispose()) });
  t('R6 traits nested dispose rejected', rr.ok === false && w.size === 0);
  // 형제: tick playerNearIds 배열 proxy dispose
  w = createLivingVillage({ seed: 1 }); w.addNpc({ id: 'a', job: 'farmer' });
  rr = w.tick({ tick: 0, hour: 12, playerNearIds: ownKeysTrap(['a'], () => w.dispose()) });
  t('R7 nearIds array dispose rejected', rr.ok === false && w.size === 0);
  // 형제: restore 깊은 nested(rumor knownBy 배열) dispose
  w = createLivingVillage({ seed: 1 }); w.addNpc({ id: 'a', job: 'farmer' });
  w.injectRumor({ id: 'r1', topic: 'hero', valence: 1, strength: 1, sourceId: 'a' });
  const snap8 = JSON.parse(JSON.stringify(w.serialize()));
  snap8.rumors[0].knownBy = ownKeysTrap(snap8.rumors[0].knownBy, () => w.dispose());
  rr = w.restore(snap8);
  t('R8 restore deep nested dispose rejected', rr.ok === false && w.size === 0);
  // 형제: getOwnPropertyDescriptor trap 재진입
  w = createLivingVillage({ seed: 1 });
  let nested9;
  rr = w.addNpc(new Proxy({ id: 'a', job: 'farmer' }, {
    getOwnPropertyDescriptor(t2, k) { nested9 = w.tick({ tick: 0, hour: 12 }); return Reflect.getOwnPropertyDescriptor(t2, k); },
  }));
  t('R9 descriptor trap nested REENTRANT, outer ok', rr.ok === true && nested9.ok === false && nested9.reason === 'REENTRANT' && w.size === 1);
  // dispose 멱등/deferred 후 정상 dispose
  t('R10 dispose after fence idempotent', w.dispose().ok === true && w.dispose().already === true && w.size === 0);
}
// 모듈 크기 예산
const bytes = readFileSync(new URL('../modules/dark_salt_living_village_v1.js', import.meta.url)).length;
t('module bytes cap', bytes <= PERF_BUDGET.moduleBytesCap);
console.log('module bytes:', bytes, '/', PERF_BUDGET.moduleBytesCap);
console.log(`QA ${pass}/${pass + fail}`);
process.exit(fail ? 1 : 0);
