/**
 * Multiscale navigation, Y up. The caller supplies the stellar world (#1026),
 * bounded async coordinator (#515) and one renderer-specific scene factory.
 */
export const WORLD_LAYERS=Object.freeze(['cluster','planet','city','ground','hangar']);
export const MODULE_VERSION='1.0.0';
const frozen=Object.freeze;
const {sin,cos,PI}=Math;
const check=(ok,field)=>{if(!ok)throw new RangeError('World stream: '+field);};
const number=(v,lo,hi)=>Number.isFinite(v)&&v>=lo&&v<=hi;
function triple(v,limits,field){
  check(Array.isArray(v)&&v.length===3&&limits.every(([lo,hi],i)=>number(v[i],lo,hi)),field);
  return frozen([v[0],v[1],v[2]]);
}
const local=v=>triple(v,[[-1e5,1e5],[-1e5,1e5],[-1e5,1e5]],'local metres');
const vec=v=>triple(v,[[-1e9,1e9],[-1e9,1e9],[-1e9,1e9]],'vector');
const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
const sub=(a,b)=>frozen([a[0]-b[0],a[1]-b[1],a[2]-b[2]]);

// Keep light years, orbital AU, body-fixed metres and room coordinates separate.
// Local axes point east, up and south, forming a right-handed system.
export function surfaceFrame({latitude,longitude,radius}={}){
  check(number(latitude,-90,90)&&number(longitude,-180,180)&&number(radius,1e4,1e8),'surface');
  const a=longitude*PI/180,b=latitude*PI/180;
  const east=frozen([cos(a),0,-sin(a)]);
  const up=frozen([cos(b)*sin(a),sin(b),cos(b)*cos(a)]);
  const south=frozen([sin(b)*sin(a),-cos(b),sin(b)*cos(a)]);
  const origin=frozen(up.map(x=>x*radius));
  return frozen({origin,east,up,south,
    toBody(metres){
      const [x,y,z]=local(metres);
      return frozen(origin.map((n,i)=>n+east[i]*x+up[i]*y+south[i]*z));
    },
    fromBody(metres){
      const v=sub(vec(metres),origin);
      return frozen([dot(v,east),dot(v,up),dot(v,south)]);
    },
    // Subtract in host doubles before handing a small delta to a float GPU.
    relative(point,eye){return sub(local(point),local(eye));}
  });
}

const view=v=>triple(v,[[-PI,PI],[-1.45,1.45],[.4,2.5]],'camera');
function views(input){
  return frozen(Object.fromEntries(WORLD_LAYERS.map(k=>[k,view(input?.[k])])));
}
const defaults=views(Object.fromEntries(WORLD_LAYERS.map(k=>[k,[0,0,1]])));
function address(site,world){
  const body=world.definition.planets.find(b=>b.id===site.planet);
  check(body&&typeof site.id==='string'&&site.id.length>0&&site.id.length<=96,'site');
  const frame=surfaceFrame(site);
  return frozen({id:site.id,planet:body.id,system:body.system,latitude:site.latitude,
    longitude:site.longitude,radius:site.radius,frame});
}

/**
 * load receives {state,site,sky,signal,own,generation}. Register per-request
 * resources using own(() => release()) immediately after allocation. Releases
 * are synchronous, idempotent per registration and in reverse allocation order.
 * The returned value stays off screen until current changes. Do not render
 * from inside a pending loader or mutate the live scene while preparing it.
 */
export function createWorldStream({world,sites,revision,createStreamCoordinator,load,onReleaseError=()=>{}}){
  check(world?.at&&Array.isArray(sites)&&sites.length>0&&typeof revision==='string'&&revision.length>0,'catalog');
  check(typeof createStreamCoordinator==='function'&&typeof load==='function'&&typeof onReleaseError==='function','adapters');
  const catalog=new Map();
  for(const site of sites){
    const link=address(site,world);
    check(!catalog.has(link.id),'duplicate site');catalog.set(link.id,link);
  }
  function parse(candidate){
    const {version,source,layer,site,day,quality,position,cameras}=candidate||{};
    check(version===1&&source===revision,'world revision');
    check(WORLD_LAYERS.includes(layer)&&catalog.has(site),'destination');
    check(quality==='mobile'||quality==='high','quality');
    check(Number.isSafeInteger(day)&&day>=0&&day<=1e9,'day');
    return frozen({version,source,layer,site,day,quality,position:local(position),cameras:views(cameras)});
  }
  let active=null,pending=null,generation=0,disposed=false,releaseErrors=0;
  const jobs=new Map();
  function safe(fn){
    try{fn();}catch(error){releaseErrors++;try{onReleaseError(error);}catch{}}
  }
  function scope(){
    let ended=false;
    const stack=[];
    return {
      own(fn){
        check(typeof fn==='function','cleanup');
        if(ended)safe(fn);else stack.push(fn);
      },
      release(){
        if(ended)return;
        ended=true;
        while(stack.length)safe(stack.pop());
      }
    };
  }
  const queue=createStreamCoordinator({
    concurrency:2,maxPending:4,
    async load(key){
      const job=jobs.get(key);
      check(job&&!job.control.signal.aborted,'cancelled');
      const {state,control,lease}=job;
      try{
        const site=catalog.get(state.site);
        const system=world.at(state.day).systems.find(s=>s.id===site.system);
        const sky=world.at(state.day,system.owner);
        const value=await load(frozen({state,site,sky,generation:job.id,own:lease.own,signal:control.signal}));
        check(value!==null&&value!==undefined,'empty scene');
        return {state,site,sky,value,lease};
      }catch(error){lease.release();throw error;}
    },
    dispose(frame){frame.lease.release();}
  });

  function cancel(){
    if(!pending)return false;
    const job=pending;
    pending=null;
    queue.cancel(job.key);
    jobs.delete(job.key);
    job.control.abort();
    job.lease.release();
    return true;
  }
  async function replace(candidate){
    check(!disposed,'disposed');
    // Validate first. A malformed save must not cancel a valid request.
    const state=parse(candidate);
    const id=++generation,key='world-'+id;
    cancel();
    // Abort or cleanup handlers may reenter the host.
    if(id!==generation||disposed)return false;
    const job={id,key,state,control:new AbortController(),lease:scope()};
    pending=job;jobs.set(key,job);
    try{
      const frame=await queue.request(key);
      if(pending!==job||disposed){frame.lease.release();return false;}
      const old=active;
      active=frame;pending=null;
      old?.lease.release();
      return true;
    }catch(error){
      job.lease.release();
      if(pending!==job||disposed)return false;
      pending=null;throw error;
    }finally{jobs.delete(key);}
  }
  const initial=frozen({version:1,source:revision,layer:'cluster',site:sites[0].id,
    day:0,quality:'mobile',position:frozen([0,0,0]),cameras:defaults});
  function go(patch={}){
    const from=active?.state??initial;
    const {layer=from.layer,site=from.site,day=from.day,quality=from.quality}=patch;
    const changed=site!==from.site;
    return replace({...from,layer,site,day,quality,position:changed?initial.position:from.position,
      cameras:changed?defaults:from.cameras});
  }
  function setView(camera,position){
    // Do not apply input captured against the outgoing scene to its successor.
    if(!active||disposed||pending)return false;
    const prev=active.state;
    const cameras=camera===undefined?prev.cameras:frozen({...prev.cameras,[prev.layer]:view(camera)});
    active.state=frozen({...prev,cameras,position:position===undefined?prev.position:local(position)});
    return true;
  }
  function dispose(){
    if(disposed)return false;
    disposed=true;cancel();queue.close();
    const old=active;active=null;old?.lease.release();return true;
  }
  return frozen({go,restore:replace,cancel,dispose,setView,
    save(){check(!!active,'no live scene');return active.state;},
    get current(){return active?.value??null;},
    get state(){return active?.state??null;},
    get target(){return pending?.state??null;},
    get stats(){return frozen({...queue.snapshot(),generation,loading:!!pending,releaseErrors,disposed});}
  });
}
