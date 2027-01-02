// Generic deterministic living-world core; fictional input only.
// Canon history is read-only. Procedural economy/maintenance is a separate overlay.
// No physical simulation, no networking, no character/asset IP.
export const VERSION='1.0.0';
const MAX_DAY=1000000, MAX_Q=1000000, MAX_SITES=256, MAX_LINKS=2048, MAX_RIGS=512;
const clone=v=>JSON.parse(JSON.stringify(v));
const die=m=>{throw new RangeError('LivingWorld: '+m)};
const int=(v,l,h,m)=>Number.isSafeInteger(v)&&v>=l&&v<=h?v:die(m);
const id=v=>typeof v==='string'&&/^[a-zA-Z0-9][a-zA-Z0-9_.:-]{0,95}$/.test(v)?v:die('id');
const label=v=>typeof v==='string'&&v.length>0&&v.length<=160?v:die('label');
const arr=(v,n,m)=>Array.isArray(v)&&v.length<=n?v:die(m);
const cmp=(a,b)=>a<b?-1:a>b?1:0;
const freeze=v=>{if(v&&typeof v==='object'&&!Object.isFrozen(v)){for(const x of Object.values(v))freeze(x);Object.freeze(v)}return v};
function unique(items,make,limit,name){
 const map=new Map();
 for(const item of arr(items,limit,name)){const v=make(item);if(map.has(v.id))die('duplicate '+name);map.set(v.id,v)}
 return map;
}
function hash(str){let h=2166136261;for(let i=0;i<str.length;i++){h^=str.charCodeAt(i);h=Math.imul(h,16777619)}return h>>>0}
const order=m=>[...m.values()].sort((a,b)=>cmp(a.id,b.id));
function sourceRef(v,sources){v=id(v);if(!sources.has(v))die('unknown source');return v}
function recordKey(day,seq){return day+':'+seq}
export function createLivingWorld(raw){
 // Contract accepts JSON-compatible data only, never executable callbacks.
 const source=clone(raw);
 const sources=unique(source.sources??[],s=>({id:id(s.id),title:label(s.title),edition:label(s.edition),locator:label(s.locator),
  status:['official','user-reviewed','fictional'].includes(s.status)?s.status:die('source status')}),1024,'source');
 const factions=unique(source.factions,f=>({id:id(f.id),name:label(f.name)}),128,'faction');
 const sites=unique(source.sites,s=>{
  const owner=id(s.owner);if(!factions.has(owner))die('owner');
  return {id:id(s.id),name:label(s.name),owner,stock:int(s.stock,0,MAX_Q,'stock'),production:int(s.production,0,MAX_Q,'production'),demand:int(s.demand,0,MAX_Q,'demand'),capacity:int(s.capacity,1,MAX_Q,'capacity')}
 },MAX_SITES,'site');
 if(!sites.size)die('no sites');
 for(const s of sites.values())if(s.stock>s.capacity)die('initial stock over capacity');
 const links=unique(source.links??[],l=>{
  const from=id(l.from),to=id(l.to);if(!sites.has(from)||!sites.has(to)||from===to)die('link sites');
  return {id:id(l.id),from,to,capacity:int(l.capacity,1,MAX_Q,'link capacity'),open: l.open===undefined?true:l.open===true?true:l.open===false?false:die('link state')}
 },MAX_LINKS,'link');
 const rigs=unique(source.rigs??[],r=>{
  if(!sites.has(r.site)||!factions.has(r.owner))die('rig site/owner');
  return {id:id(r.id),name:label(r.name),site:r.site,owner:r.owner,parts:[...new Set(arr(r.parts??[],64,'parts').map(id))].sort(cmp)}
 },MAX_RIGS,'rig');
 const events=arr(source.events??[],10000,'events').map(e=>{
  const day=int(e.day,0,MAX_DAY,'event day'), sequence=int(e.sequence,0,100000,'event sequence');
  const sourceId=sourceRef(e.sourceId,sources), target=id(e.target);
  if(e.type==='site-owner'||e.type==='rig-owner'){
   const map=e.type==='site-owner'?sites:rigs;if(!map.has(target)||!factions.has(e.value))die('owner event target');
  }else if(e.type==='link-open'){
   if(!links.has(target)||typeof e.value!=='boolean')die('route event');
  }else if(e.type==='rig-site'){
   if(!rigs.has(target)||!sites.has(e.value))die('rig site event');
  }else die('event type');
  return {day,sequence,sourceId,type:e.type,target,value:e.value}
 }).sort((a,b)=>a.day-b.day||a.sequence-b.sequence);
 const keys=new Set();for(const e of events){let k=recordKey(e.day,e.sequence);if(keys.has(k))die('duplicate event sequence');keys.add(k)}
 const definitionId=hash(JSON.stringify(source)).toString(16).padStart(8,'0');
 let day=0,cursor=0;const serviceLog=[];
 const stocks=new Map(order(sites).map(s=>[s.id,s.stock]));
 const owners=new Map(order(sites).map(s=>[s.id,s.owner]));
 const opened=new Map(order(links).map(l=>[l.id,l.open]));
 const machine=new Map(order(rigs).map(r=>[r.id,{owner:r.owner,site:r.site,parts:[...r.parts],hours:0,wear:0,history:[]}]));
 let totals={produced:0,consumed:0,overflow:0,unmet:0,traded:0}, daily=[], lastAudit=null;
 function applyAtDay(){
  while(cursor<events.length&&events[cursor].day===day){
   const e=events[cursor++];
   if(e.type==='site-owner')owners.set(e.target,e.value);
   else if(e.type==='link-open')opened.set(e.target,e.value);
   else {const r=machine.get(e.target); if(e.type==='rig-owner')r.owner=e.value;else r.site=e.value;
    r.history.push({day,kind:e.type,value:e.value,origin:'source',sourceId:e.sourceId})}
  }
 }
 applyAtDay();
 function ledgerStep(){
  day++;applyAtDay();
  const before=[...stocks.values()].reduce((a,b)=>a+b,0);
  let produced=0,consumed=0,overflow=0,unmet=0,traded=0;
  const remaining=new Map(),demand=new Map(),moves=[];
  for(const s of order(sites)){
   const available=stocks.get(s.id)+s.production;produced+=s.production;
   remaining.set(s.id,available);demand.set(s.id,s.demand)
  }
  // Reserve local consumption first. Transfer only surpluses from the start-of-day
  // production balance; inbound goods may not be re-exported in this tick.
  const exportable=new Map(order(sites).map(s=>[s.id,Math.max(0,remaining.get(s.id)-s.demand)]));
  const deficit=new Map(order(sites).map(s=>[s.id,Math.max(0,s.demand-remaining.get(s.id))]));
  for(const l of order(links)){
   if(!opened.get(l.id))continue;
   const q=Math.min(l.capacity,exportable.get(l.from),deficit.get(l.to));
   if(q<=0)continue;
   exportable.set(l.from,exportable.get(l.from)-q);deficit.set(l.to,deficit.get(l.to)-q);
   moves.push({id:l.id,from:l.from,to:l.to,quantity:q});traded+=q
  }
  for(const m of moves){remaining.set(m.from,remaining.get(m.from)-m.quantity);remaining.set(m.to,remaining.get(m.to)+m.quantity)}
  daily=[];
  for(const s of order(sites)){
   const a=remaining.get(s.id),used=Math.min(a,demand.get(s.id)),left=a-used;
   const stored=Math.min(left,s.capacity),lost=left-stored,miss=s.demand-used;
   consumed+=used;overflow+=lost;unmet+=miss;stocks.set(s.id,stored);
   daily.push({id:s.id,owner:owners.get(s.id),stock:stored,unmet:miss,origin:'procedural'})
  }
  const after=[...stocks.values()].reduce((a,b)=>a+b,0);
  if(before+produced!==after+consumed+overflow)die('conservation invariant');
  for(const [k,v] of Object.entries({produced,consumed,overflow,unmet,traded})){if(!Number.isSafeInteger(totals[k]+v))die('counter overflow');totals[k]+=v}
  lastAudit={day,before,produced,consumed,overflow,unmet,traded,after,moves};
 }
 // No skipped canonical events. Distant sites use daily state; local scene adds
 // transient hourly visual activity without updating canonical/daily state.
 function advanceTo(target,{maxDays=366}={}){
  int(target,day,MAX_DAY,'target day');int(maxDays,1,3660,'work budget');
  const end=Math.min(target,day+maxDays);
  while(day<end)ledgerStep();
  return freeze({day,target,complete:day===target,remaining:target-day});
 }
 function view(focus=null,hour=12){
  if(focus!==null&&!sites.has(focus))die('focus');int(hour,0,23,'hour');
  const state=order(sites).map(s=>{
   const miss=daily.find(d=>d.id===s.id)?.unmet??null;
   const item={id:s.id,name:s.name,owner:owners.get(s.id),stock:stocks.get(s.id),capacity:s.capacity,unmet:miss,detail:s.id===focus?'local-hourly':'remote-daily',origin:'procedural'};
   if(s.id===focus)item.visualActivity={hour,trafficIndex:hash(s.id+':'+day+':'+hour)%101,origin:'procedural-visual-only'};
   return item
  });
  return freeze({version:VERSION,day,focus,sites:state,links:order(links).map(l=>({...l,open:opened.get(l.id)})),rigs:order(rigs).map(r=>({...clone(machine.get(r.id)),id:r.id,name:r.name,origin:'mixed-source-and-procedural'})),totals:clone(totals),audit:clone(lastAudit),sources:order(sources).map(clone),sourceEvents:events.slice(0,cursor).map(clone)});
 }
 function serviceRig(rigId,action){
  const r=machine.get(rigId);if(!r)die('rig');const a=clone(action),kind=a.kind;const note=label(a.note);
  if(serviceLog.length>=10000)die('service log capacity');
  if(r.history.length>=10000)die('rig history capacity');
  if(kind==='operate'){
   const hours=int(a.hours,1,24,'hours');if(r.hours+hours>MAX_Q)die('hours limit');
   const today=r.history.filter(h=>h.day===day&&h.kind==='operate').reduce((sum,h)=>sum+h.hours,0);if(today+hours>24)die('daily hours limit');
   r.hours+=hours;r.wear=Math.min(10000,r.wear+hours*10);
  }else if(kind==='repair'){
   const amount=int(a.amount,1,10000,'repair');r.wear=Math.max(0,r.wear-amount)
  }else if(kind==='replace-part'){
   const part=id(a.part);if(!r.parts.includes(part))die('unknown part');
   r.wear=Math.max(0,r.wear-250)
  }else die('procedural action may not change source fields');
  r.history.push({day,kind,note,origin:'procedural',...(kind==='operate'?{hours:a.hours}:kind==='repair'?{amount:a.amount}:{part:a.part})});
  serviceLog.push({day,rigId,action:{kind,note,...(kind==='operate'?{hours:a.hours}:kind==='repair'?{amount:a.amount}:{part:a.part})}});
  return freeze(clone(r));
 }
 // Only canonical events may set political ownership, rig ownership/location
 // or route availability. No arbitrary event-edit method is exposed.
 function save(){return freeze({version:VERSION,definitionId,day,serviceLog:clone(serviceLog)})}
 return freeze({advanceTo,view,serviceRig,save,get day(){return day}});
}

// Explicit bounded replay, source fields are never accepted from the save.
export function restoreLivingWorld(definition,saved,{maxReplayDays=3660}={}){
 const copy=clone(saved);const world=createLivingWorld(definition);
 if(copy.version!==VERSION||copy.definitionId!==world.save().definitionId)die('save source revision');
 int(maxReplayDays,1,36600,'restore work budget');int(copy.day,0,maxReplayDays,'restore day');
 let prev=0;
 for(const item of arr(copy.serviceLog,10000,'service log')){
  int(item.day,prev,copy.day,'service date');
  while(!world.advanceTo(item.day,{maxDays:3660}).complete){}
  world.serviceRig(item.rigId,item.action);prev=item.day
 }
 while(!world.advanceTo(copy.day,{maxDays:3660}).complete){}
 return world
}
