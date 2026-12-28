// Synthetic host fault matrix for real autoplay public API + scenario runner.
// Fake game fixture adapted from test_device_qa_autoplay_v1.mjs, isolated
// memory-only, no live player storage or hardware claims.
import assert from 'node:assert/strict';
import {createDeviceQaAutoplay,AUTOPLAY_PLAN} from '../src/dungeon/device_qa_autoplay_v1.js';
const CTX={B:{},C:{}};
function createFakeGame(opts = {}) {
  let state = { phase: 'TITLE', seed: 1, rpg: { dungeon: { activeRun: null, runs: 0 }, guild: {} }, __fresh: true };
  const store = {
    get state() { return state; },
    set(n) { state = n; store.sets = (store.sets || 0) + 1; },
  };
  let time = 0;
  let floor = -1, active = false, died = false;
  let player = { x: 0, z: 12.3 };
  let hp = 100, maxHp = 100, mp = 30, maxMp = 30;
  let potions = { hp: 4, mp: 4 };
  let cds = {};
  let joy = { x: 0, z: 0 };
  let rolling = false, rollUntil = 0, dodgeReadyAt = 0, invulnUntil = 0;
  let autoHunt = false;
  let enemies = [];
  let seq = 0, killSeq = 0;
  const counts = { dispatch: {}, cast: {}, dodge: 0, setMove: 0, autoHunt: 0, debug: 0 };

  function run() { return state && state.rpg && state.rpg.dungeon ? state.rpg.dungeon.activeRun : null; }
  function mkEnemy(x, z) {
    seq += 1;
    return { id: seq, type: 'skeleton_warrior', x, z, hp: opts.enemyHp || 60, maxHp: opts.enemyHp || 60, alive: true, nextHitAt: 0 };
  }
  function setFloor(f) {
    floor = f; active = f >= 0;
    cds = {}; joy = { x: 0, z: 0 }; rolling = false; rollUntil = 0; dodgeReadyAt = 0; invulnUntil = 0; autoHunt = false; died = false;
    if (f === 0) { player = { x: 0, z: 12.3 }; enemies = []; hp = maxHp; mp = maxMp; }
    else if (f === 1) {
      player = { x: 0, z: opts.playerStartZ != null ? opts.playerStartZ : 15.5 };
      enemies = opts.noEnemies ? [] : [mkEnemy(-5.8, 7.2), mkEnemy(6.0, 6.8), mkEnemy(-11.5, 8.4), mkEnemy(12.5, 7.9)];
    } else { player = { x: 0, z: 0 }; enemies = opts.noEnemies ? [] : [mkEnemy(3, 0)]; }
  }
  function nearest() {
    let best = null, bd = Infinity;
    for (const e of enemies) {
      if (!e.alive) continue;
      const d = Math.hypot(e.x - player.x, e.z - player.z);
      if (d < bd) { bd = d; best = e; }
    }
    return best;
  }
  function damageNearest(kind) {
    const t = nearest();
    if (!t) return false;
    const d = Math.hypot(t.x - player.x, t.z - player.z);
    if (d > (opts.cheatRange ? 999 : 3.2)) return false;
    t.hp -= (kind === 'attack' ? 30 : 30);
    if (t.hp <= 0) {
      t.alive = false; killSeq += 1;
      dispatch({ type: 'DUNGEON_KILL', enemyType: t.type, killId: 'k' + killSeq });
    }
    return true;
  }
  function dispatch(intent) {
    if (!intent || typeof intent.type !== 'string') return false;
    counts.dispatch[intent.type] = (counts.dispatch[intent.type] || 0) + 1;
    let r = true;
    switch (intent.type) {
      case 'START_GAME': if (state.phase !== 'TITLE') r = false; else state.phase = 'HUB'; break;
      case 'ENTER_DUNGEON': {
        if (intent.village !== true || state.phase !== 'HUB') { r = false; break; }
        state.phase = 'DUNGEON';
        state.rpg.dungeon.runs = (state.rpg.dungeon.runs || 0) + 1;
        state.rpg.dungeon.activeRun = {
          id: opts.runIdFixed || ('run-' + state.seed + '-' + state.rpg.dungeon.runs), floor: opts.villageFloor != null ? opts.villageFloor : 0,
          killed: 0, kills: {}, potionsUsed: 0, hitsTaken: 0, floorCleared: false, victory: false, defeated: false,
        };
        setFloor(state.rpg.dungeon.activeRun.floor);
        break;
      }
      case 'DUNGEON_WARP': {
        const rr = run();
        if (!rr || state.phase !== 'DUNGEON' || opts.warpReject) { r = false; break; }
        rr.floor = Number(intent.floor) || 1; rr.killed = 0; rr.kills = {}; rr.potionsUsed = 0; rr.hitsTaken = 0; rr.floorCleared = false;
        setFloor(rr.floor);
        break;
      }
      case 'DUNGEON_KILL': { const rr = run(); if (!rr) { r = false; break; } rr.killed += 1; rr.kills[intent.enemyType] = (rr.kills[intent.enemyType] || 0) + 1; break; }
      case 'DUNGEON_POTION_USED': { const rr = run(); if (!rr) { r = false; break; } rr.potionsUsed += 1; break; }
      case 'DUNGEON_HIT': { const rr = run(); if (rr) rr.hitsTaken += 1; break; }
      case 'DUNGEON_DEFEAT': break;
      default: break;
    }
    if (typeof opts.persist === 'function') { try { opts.persist(state); } catch { /* noop */ } }
    return r;
  }
  const engine = {
    get active() { return active; },
    playerPos() { return { x: +player.x.toFixed(2), z: +player.z.toFixed(2) }; },
    setMove(x, z) { counts.setMove += 1; joy = { x: Number(x) || 0, z: Number(z) || 0 }; },
    setAutoHunt(v) { counts.autoHunt += 1; autoHunt = !!v && floor >= 1 && !opts.blockAutoHunt; return autoHunt; },
    isAutoHunt() { return autoHunt; },
    cast(id) {
      counts.cast[id] = (counts.cast[id] || 0) + 1;
      if (floor < 0 || state.phase !== 'DUNGEON') return { ok: false, reason: 'inactive' };
      if (died) return { ok: false, reason: 'frozen' };
      if (opts.rejectCasts) return { ok: false, reason: 'cooldown' };
      if (id === 'potion_hp' || id === 'potion_mp') {
        if (id === 'potion_hp' && hp >= maxHp) return { ok: false, reason: 'full' };
        if (potions.hp <= 0) return { ok: false, reason: 'empty' };
        potions.hp -= 1; hp = Math.min(maxHp, hp + 40);
        dispatch({ type: 'DUNGEON_POTION_USED' });
        return { ok: true, skill: { id } };
      }
      if (typeof cds[id] === 'number' && cds[id] > time) return { ok: false, reason: 'cooldown' };
      if (id === 'attack') { cds.attack = time + 0.5; damageNearest('attack'); return { ok: true, skill: { id: 'attack' } }; }
      if (id === 'whirlwind' || id === 'smash' || id === 'charge') {
        if (opts.blockSkills) return { ok: false, reason: 'mana' };
        if (mp < 10) return { ok: false, reason: 'mana' };
        mp -= 10; cds[id] = time + 5; damageNearest(id);
        return { ok: true, skill: { id } };
      }
      return { ok: false, reason: 'unknown' };
    },
    dodge() {
      counts.dodge += 1;
      if (opts.dodgeThrows) throw new Error('boom-dodge');
      if (died || opts.noDodge) return false;
      if (time < dodgeReadyAt) return false;
      dodgeReadyAt = time + 1.5; invulnUntil = time + 0.44; rolling = true; rollUntil = time + 0.3;
      return true;
    },
    debug() {
      counts.debug += 1;
      const rr = run();
      return {
        active: active && state.phase === 'DUNGEON', frozen: !!opts.frozen, died, floor, floorId: floor === 0 ? 'village' : 'crypt',
        heroClass: 'warrior', classSkills: ['whirlwind', 'smash', 'charge'], time: +time.toFixed(2),
        player: { x: +player.x.toFixed(2), z: +player.z.toFixed(2), hp, maxHp, mp: Math.round(mp), maxMp },
        rt: { cds: { ...cds }, potions: { ...potions }, buffLeft: 0, shield: 0, hp, mp: Math.round(mp), maxHp },
        enemies: (opts.poisonEnemies && floor === 1)
          ? [{ id: 999, type: 'poison', x: 0, z: 0, hp: 1, maxHp: 1, get alive() { throw new Error('boom-enemy'); } }]
          : enemies.map((e) => ({ id: e.id, type: e.type, x: +e.x.toFixed(2), z: +e.z.toFixed(2), hp: e.hp, maxHp: e.maxHp, alive: e.alive })),
        alive: enemies.filter((e) => e.alive).length, total: enemies.length,
        auto: { on: autoHunt }, rolling, dodgeReady: +Math.max(0, dodgeReadyAt - time).toFixed(2), invuln: +Math.max(0, invulnUntil - time).toFixed(2),
        telemetry: { potionsUsed: rr ? rr.potionsUsed : 0, hitsTaken: rr ? rr.hitsTaken : 0 },
      };
    },
  };
  function advance(ms) {
    const dt = ms / 1000;
    time += dt;
    if (rolling && time >= rollUntil) rolling = false;
    if (floor < 0 || !active) return;
    const m = Math.hypot(joy.x, joy.z);
    if (m > 0.01 && !opts.neverMove) {
      const sp = opts.moveSpeed || 6;
      player.x += joy.x * sp * dt; player.z += joy.z * sp * dt;
      if (floor === 0) player.x = Math.max(-10, Math.min(10, player.x));
    }
    if (floor >= 1 && !died && !opts.enemiesNeverHit) {
      for (const en of enemies) {
        if (!en.alive) continue;
        const d = Math.hypot(en.x - player.x, en.z - player.z);
        if (d <= 2.4 && time >= en.nextHitAt) {
          en.nextHitAt = time + 1.0;
          if (opts.dieOnHit) { hp = 0; died = true; dispatch({ type: 'DUNGEON_DEFEAT' }); break; }
          hp = Math.max(1, hp - 8);
          dispatch({ type: 'DUNGEON_HIT' });
        }
      }
    }
    if (autoHunt && !died && !opts.noAutoKill) {
      const t = nearest();
      if (t) {
        const d = Math.hypot(t.x - player.x, t.z - player.z);
        if (d > 1.8) { player.x += ((t.x - player.x) / d) * 5 * dt; player.z += ((t.z - player.z) / d) * 5 * dt; }
        else engine.cast('attack');
      }
    }
    if (mp < maxMp) mp = Math.min(maxMp, mp + 3.2 * dt);
  }
  function createFreshState(seed) {
    return { phase: 'TITLE', seed, rpg: { dungeon: { activeRun: null, runs: 0 }, guild: {} }, __fresh: true };
  }
  return {
    getState: () => state,
    dispatch,
    getEngine: () => engine,
    getStore: () => store,
    getCtx: () => CTX,
    createFreshState,
    advance,
    counts,
    store,
    engine,
    get lastInput() { return { x: joy.x, z: joy.z, autoHunt }; },
  };
}

function drive(ap, game, nowRef, { maxLoops = 600, stepMs = 100, onLoop } = {}) {
  let n = 0;
  while (ap.running && n < maxLoops) {
    nowRef.t += stepMs;
    game.advance(stepMs);
    ap.tick();
    n += 1;
    if (typeof onLoop === 'function') onLoop(n);
  }
  return n;
}


let checks=0;
const eq=(a,b,m)=>{assert.equal(a,b,m);checks++;};
const modes=['normal','movement-blocked','mana','cooldown','cast-throws','missing-receipt','frozen','simulation-stalled'];
const results=[];
for(const mode of modes)for(let seed=1;seed<=10;seed++){
 const game=createFakeGame(),now={t:1000},e=game.engine;
 const cast=e.cast.bind(e),debug=e.debug.bind(e),advance=game.advance.bind(game);
 const attempts={count:0,moves:0};
 let attacked=false,simStart=null;
 e.cast=id=>{
  if(id==='attack'){const res=cast(id);if(res.ok)attacked=true;return res;}
  if(!['whirlwind','smash','charge'].includes(id))return cast(id);
  attempts.count++;
  if(mode==='mana'||mode==='cooldown'||mode==='simulation-stalled')return {ok:false,reason:mode==='mana'?'mana':'cooldown'};
  if(mode==='cast-throws')throw Error('synthetic cast error');
  if(mode==='missing-receipt')return {ok:true,skill:{id}};
  return cast(id);
 };
 e.debug=()=>{
  const d=debug();
  if(attacked&&mode==='frozen')d.frozen=true;
  if(attacked&&mode==='movement-blocked')d.enemies=d.enemies.map(x=>({...x,x:d.player.x+12,z:d.player.z}));
  if(attacked&&simStart===null)simStart=d.time;
  return d;
 };
 const move=e.setMove.bind(e);
 e.setMove=(x,z)=>{if(attacked&&mode==='movement-blocked'&&(x||z)){attempts.moves++;return;}return move(x,z);};
 game.advance=ms=>{if(!(attacked&&mode==='simulation-stalled'))advance(ms);};
 const ap=createDeviceQaAutoplay({}, {game,hook:null,now:()=>now.t,isolation:null,titleOnly:false,createFreshState:s=>game.createFreshState(s),seed});
 eq(ap.start().started,true);
 drive(ap,game,now,{maxLoops:1000,stepMs:100});
 const report=ap.getReport(),skill=report.steps.find(x=>x.id==='skill');
 eq(report.steps.slice(0,7).every(x=>x.outcome==='pass'),true);
 eq(report.steps.slice(0,7).length,7);
 eq(report.attested,false);eq(report.finalPass,false);
 if(mode==='normal'){eq(skill?.outcome,'pass');eq(report.status,'completed');}
 else{
  eq(skill?.outcome,'timeout');eq(skill?.receiptId,null);
  eq(skill?.reason,'timeout');eq(report.status,'failed');eq(report.endReason,'step-timeout');
  eq(skill.endedAtMs-skill.startedAtMs,AUTOPLAY_PLAN.find(x=>x.id==='skill').timeoutMs);
  eq(report.steps.length,8);
  eq(attempts.count>0,!['movement-blocked','frozen'].includes(mode));
  if(mode==='movement-blocked')eq(attempts.moves>0,true);
  if(mode==='simulation-stalled')eq(debug().time,simStart);
 }
 if(seed===1)results.push({mode,outcome:skill?.outcome,reason:skill?.reason,attempts:attempts.count,moves:attempts.moves});
}
console.log(JSON.stringify(results));
console.log('ASTRA autoplay skill fault QA '+checks+' PASS; synthetic host; timeout reason currently collapses all failures');
