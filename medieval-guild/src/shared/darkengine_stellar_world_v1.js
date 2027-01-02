/**
 * DarkEngine · stellar world v1. No renderer, globals, wall clock or game content.
 * Distances use light years for system anchors and AU for local circular orbits.
 * Time is counted in whole simulation days. Day 0 is the host's chosen epoch.
 */
export const MODULE_VERSION = '1.0.0';
export const AU_PER_LY = 63241.07708426628;
const LIMIT = 1000000000;
const own = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
function requireValue(ok, message) {
  if (!ok) throw new TypeError('StellarWorld: ' + message);
}
function integer(x, min, max, key) {
  requireValue(Number.isSafeInteger(x) && x >= min && x <= max, key);
  return x;
}
const dayNumber = x => integer(x, 0, LIMIT, 'day');
const percent = x => integer(x, 0, 100, 'percentage');
const real = (n, min, max) => Number.isFinite(n) && n >= min && n <= max;
const pair = (a, b) => a < b ? a + '/' + b : b + '/' + a;
function freeze(value) {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    for (const child of Object.values(value)) freeze(child);
    Object.freeze(value);
  }
  return value;
}
function fields(obj, allowed) {
  requireValue(obj && typeof obj === 'object' && !Array.isArray(obj) &&
    Object.getPrototypeOf(obj) === Object.prototype, 'expected a JSON object');
  const keys = allowed.split(' ');
  for (const key of Object.keys(obj)) requireValue(keys.includes(key), 'unknown field ' + key);
}
function list(items, min, max, key) {
  requireValue(Array.isArray(items) && items.length >= min && items.length <= max, key);
  return items;
}
function name(s) {
  requireValue(typeof s === 'string' && s.trim().length && s.length <= 100 &&
    !/[\u0000-\u001f]/.test(s), 'name');
}
function ref(table, id) {
  requireValue(typeof id === 'string' && table.has(id), 'unknown id ' + String(id));
  return table.get(id);
}
function calendarIndex(eras, day) {
  let lo=0, hi=eras.length;
  while (lo+1<hi) {
    const mid=(lo+hi)>>1;
    if (eras[mid].day<=day) lo=mid;
    else hi=mid;
  }
  return lo;
}
function nextWindow(lane, day) {
  const phase = ((day-lane.offset)%lane.period+lane.period)%lane.period;
  return phase < lane.window ? day : day + lane.period - phase;
}

/** Build a validated, immutable catalog and index its historical changes once. */
export function createStellarWorld(input) {
  // The author keeps ownership of the supplied JSON. Reject malformed data before
  // making any live view available. No implicit numeric or boolean conversions.
  const d = structuredClone(input);
  fields(d,'schema name daysPerYear factions systems planets lanes people rigs events');
  requireValue(d.schema === 1,'schema');
  name(d.name);
  integer(d.daysPerYear,1,10000,'daysPerYear');
  const all = new Set();
  function catalog(key, min, max, keys, check) {
    const result = new Map();
    for (const o of list(d[key],min,max,key)) {
      fields(o,'id name ' + keys);
      requireValue(typeof o.id === 'string' && /^[a-z][a-z0-9_-]{0,47}$/.test(o.id)
        && !all.has(o.id),'duplicate or invalid id in '+key);
      if (key !== 'lanes') name(o.name);
      all.add(o.id);
      check(o);
      result.set(o.id,o);
    }
    return result;
  }
  const factions=catalog('factions',1,32,'color',o=>{
    requireValue(typeof o.color==='string' && /^#[0-9a-fA-F]{6}$/.test(o.color),'color');
  });
  const anchors = new Set();
  const systems=catalog('systems',1,128,'pos owner',o=>{
    ref(factions,o.owner);
    const pos=list(o.pos,3,3,'system coordinates');
    requireValue([...pos].every(v=>real(v,-1e7,1e7)) && !anchors.has(pos.join(',')),'system position');
    anchors.add(pos.join(','));
  });
  const planets=catalog('planets',0,1024,'system au period phase tilt',o=>{
    ref(systems,o.system);
    integer(o.period,1,LIMIT,'orbit period');
    requireValue(real(o.au,0.00001,1e5)&&real(o.phase,0,360)&&real(o.tilt,-180,180),'orbit');
  });
  const exits=new Map(d.systems.map(o=>[o.id,[]]));
  const lanes=catalog('lanes',0,512,'a b days period window offset blocked',o=>{
    ref(systems,o.a); ref(systems,o.b);
    requireValue(o.a!==o.b && typeof o.blocked==='boolean','lane endpoints or blockade');
    integer(o.days,1,1000000,'flight days');
    integer(o.period,1,LIMIT,'lane period');
    integer(o.window,1,o.period,'departure window');
    integer(o.offset,0,o.period-1,'lane offset');
    exits.get(o.a).push([o,o.b]);
    exits.get(o.b).push([o,o.a]);
  });
  const people=catalog('people',0,1024,'role',o=>{
    requireValue(['pilot','partner'].includes(o.role),'role');
  });
  function checkSeat(id, role) {
    if (id !== null) requireValue(ref(people,id).role===role,'expected '+role);
  }
  function crew(o) {
    checkSeat(o.pilot,'pilot');
    checkSeat(o.partner,'partner');
    percent(o.sync);
    requireValue((o.pilot && o.partner) || o.sync===0,'sync requires both seats');
    return {pilot:o.pilot,partner:o.partner,sync:o.sync};
  }
  const rigs=catalog('rigs',0,256,'owner pilot partner sync hull base cost',o=>{
    ref(factions,o.owner);
    crew(o); percent(o.hull);
    integer(o.base,1,100000000,'base output');
    integer(o.cost,0,100000000,'repair unit cost');
  });

  // Copy only tables actually changed by this date. Internal maps never escape.
  let owners = new Map(d.systems.map(s=>[s.id,s.owner]));
  let closed = new Map(d.lanes.map(l=>[l.id,l.blocked]));
  let units = new Map(rigs), treaties = new Map();
  function snapshot(day) {
    const assigned=new Set();
    for (const rig of units.values()) for (const id of [rig.pilot,rig.partner]) {
      if (id===null) continue;
      requireValue(!assigned.has(id),'double assignment '+id+' on day '+day);
      assigned.add(id);
    }
    return {day,owners,closed,units,treaties};
  }
  const eras=[snapshot(0)];
  let last=-1;
  for (const event of list(d.events,0,1024,'events')) {
    fields(event,'day title changes');
    dayNumber(event.day);
    requireValue(event.day>last,'events must be strictly chronological, group same-day changes');
    last=event.day; name(event.title);
    const before=eras[eras.length-1], writes=new Set();
    function write(key) {
      requireValue(!writes.has(key),'conflicting change '+key);
      writes.add(key);
    }
    for (const c of list(event.changes,0,64,'changes')) {
      switch(c?.type) {
        case 'control': {
          fields(c,'type system owner');
          ref(systems,c.system); ref(factions,c.owner); write('system/'+c.system);
          if (owners===before.owners) owners=new Map(owners);
          owners.set(c.system,c.owner);
          break;
        }
        case 'passage': {
          fields(c,'type lane blocked');
          ref(lanes,c.lane); write('lane/'+c.lane);
          requireValue(typeof c.blocked==='boolean','blocked');
          if (closed===before.closed) closed=new Map(closed);
          closed.set(c.lane,c.blocked);
          break;
        }
        case 'treaty': {
          fields(c,'type a b relation');
          ref(factions,c.a); ref(factions,c.b);
          requireValue(c.a!==c.b && ['neutral','allied','war'].includes(c.relation),'relation');
          const key=pair(c.a,c.b); write('treaty/'+key);
          if (treaties===before.treaties) treaties=new Map(treaties);
          treaties.set(key,c.relation);
          break;
        }
        case 'crew':
        case 'hull':
        case 'transfer': {
          const old=ref(units,c.rig);
          write(c.type+'/'+c.rig);
          let update;
          if (c.type==='crew') {
            fields(c,'type rig pilot partner sync');
            update=crew(c);
          } else if (c.type==='hull') {
            fields(c,'type rig hull');
            update={hull:percent(c.hull)};
          } else {
            fields(c,'type rig owner'); ref(factions,c.owner); update={owner:c.owner};
          }
          if (units===before.units) units=new Map(units);
          units.set(c.rig,{...old,...update});
          break;
        }
        default: throw new TypeError('StellarWorld: unknown event type');
      }
    }
    // Simultaneous swaps are legal, double assignments at the end of a day are not.
    if (last===0) eras[0]=snapshot(0);
    else eras.push(snapshot(last));
  }
  freeze(d);
  const eraAt=day=>eras[calendarIndex(eras,dayNumber(day))];
  function stance(era,a,b) {
    return a===b ? 'self' : era.treaties.get(pair(a,b)) || 'neutral';
  }
  function relation(a,b,day) {
    ref(factions,a); ref(factions,b);
    return stance(eraAt(day),a,b);
  }
  function access(era,lane,faction) {
    if (era.closed.get(lane.id)) return 'blocked';
    if (faction!==null && (stance(era,faction,era.owners.get(lane.a))==='war' ||
        stance(era,faction,era.owners.get(lane.b))==='war')) return 'war';
    return 'open';
  }
  // A window constrains departure only. Blockades and hostile control apply
  // continuously through arrival (inclusive). Jump between events, never days.
  function departure(lane,start,faction) {
    let candidate=nextWindow(lane,start);
    let i=calendarIndex(eras,candidate);
    while (i<eras.length && candidate+lane.days<=LIMIT) {
      if (access(eras[i],lane,faction)!=='open') {
        if (++i===eras.length) return null;
        candidate=nextWindow(lane,eras[i].day);
        i=calendarIndex(eras,candidate);
        continue;
      }
      if (i+1===eras.length || eras[i+1].day>candidate+lane.days) return candidate;
      ++i;
    }
    return null;
  }
  function checkFaction(id) { if (id!==null) ref(factions,id); }
  function transit(laneId,start,faction=null) {
    checkFaction(faction);
    return departure(ref(lanes,laneId),dayNumber(start),faction);
  }
  // Docked traffic may wait even through hostile changes of port ownership.
  // Access is checked only from departure through arrival, inclusive. This
  // free waiting preserves FIFO. Neutral traffic still observes blockades
  // and launch windows.
  function plan(from,to,start,faction=null) {
    ref(systems,from); ref(systems,to); dayNumber(start); checkFaction(faction);
    const arrival=new Map([[from,start]]), previous=new Map(), done=new Set();
    for (;;) {
      let u=null, time=Infinity;
      for (const [id,t] of arrival) if (!done.has(id) && t<time) {u=id;time=t;}
      if (u===null) return null;
      if (u===to) break;
      done.add(u);
      for (const [lane,v] of exits.get(u)) {
        if (done.has(v)) continue;
        const leave=departure(lane,time,faction);
        if (leave===null) continue;
        const end=leave+lane.days;
        if (end >= (arrival.get(v) ?? Infinity)) continue;
        arrival.set(v,end);
        previous.set(v,{lane:lane.id,from:u,to:v,wait:leave-time,leave,arrive:end});
      }
    }
    const legs=[];
    for (let v=to;v!==from;) {
      const leg=previous.get(v); legs.unshift(leg); v=leg.from;
    }
    return freeze({from,to,start,arrive:arrival.get(to),days:arrival.get(to)-start,
      wait:legs.reduce((s,l)=>s+l.wait,0),legs});
  }

  function local(body,day) {
    if (systems.has(body)) return {anchor:systems.get(body),offset:[0,0,0]};
    const p=ref(planets,body);
    const a=2*Math.PI*((day%p.period)/p.period+p.phase/360);
    const t=p.tilt*Math.PI/180, r=p.au*Math.sin(a);
    return {anchor:systems.get(p.system),offset:[p.au*Math.cos(a),r*Math.sin(t),r*Math.cos(t)]};
  }
  // Subtract anchors before converting ly to AU. Never send a galaxy-sized
  // absolute translation to a Float32 model matrix for a local orbit.
  function relativeAU(body,origin,day) {
    dayNumber(day);
    const a=local(body,day), b=local(origin,day);
    return Object.freeze(a.offset.map((n,i)=>
      (a.anchor.pos[i]-b.anchor.pos[i])*AU_PER_LY + (n-b.offset[i])));
  }
  function at(day,faction=null) {
    const e=eraAt(day);
    checkFaction(faction);
    return freeze({
      day,year:1+Math.floor(day/d.daysPerYear),dayOfYear:1+day%d.daysPerYear,
      systems:d.systems.map(s=>({...s,owner:e.owners.get(s.id)})),
      planets:d.planets.map(p=>({...p,localAU:relativeAU(p.id,p.system,day)})),
      lanes:d.lanes.map(l=>{
        const status=access(e,l,faction);
        const next=departure(l,day,faction);
        return {...l,blocked:e.closed.get(l.id),status:status!=='open'?status:
          next===day?'open':nextWindow(l,day)!==day?'window':'unsafe',next};
      }),
      rigs:Array.from(e.units.values(),r=>{
        const ready=!!(r.pilot && r.partner && r.sync && r.hull);
        return {...r,ready,power:ready?Math.floor(r.base*r.sync*r.hull/10000):0,
          repairCost:(100-r.hull)*r.cost};
      }),
      events:d.events.filter(ev=>ev.day<=day).map(({day,title})=>({day,title}))
    });
  }
  // Edits are functional. The caller swaps worlds only after the entire future
  // timeline passes validation, and can keep the previous instance for undo.
  function withEvent(event) {
    fields(event,'day title changes');
    dayNumber(event.day);
    const events=d.events.slice();
    const i=events.findIndex(e=>e.day>=event.day);
    requireValue(i<0 || events[i].day!==event.day,'date already occupied');
    events.splice(i<0?events.length:i,0,event);
    return createStellarWorld({...d,events});
  }
  function withSystem(system,{planets:children=[],lanes:connections=[]}={}) {
    requireValue(system && Array.isArray(children) && Array.isArray(connections) &&
      children.every(p=>p?.system===system.id) &&
      connections.every(l=>l?.a===system.id||l?.b===system.id),'new system linkage');
    return createStellarWorld({...d,systems:[...d.systems,system],
      planets:[...d.planets,...children],lanes:[...d.lanes,...connections]});
  }
  return Object.freeze({definition:d,at,relativeAU,relation,transit,plan,withEvent,withSystem});
}
