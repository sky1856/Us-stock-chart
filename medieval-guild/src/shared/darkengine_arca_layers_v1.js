// B03: layer-specific surfaces. A01 is reused for each individual floor;
// overlap in XZ is intentional, and transitions require explicit portals.
import {createArcaSurface} from './darkengine_arca_surface_v1.js';
const F=Number.isFinite,check=(x,m)=>{if(!x)throw RangeError(m);};
const v2=v=>Array.isArray(v)&&v.length===2&&Array.from(v).every(F),id=s=>typeof s==='string'&&s.length>0&&s.length<=128;
export function createLayeredSurface({layers,portals=[]}={}){
 check(Array.isArray(layers)&&layers.length>0&&layers.length<=128&&Array.isArray(portals)&&portals.length<=4096,'layers');
 const map=new Map(),byPortal=new Map();
 for(const l of layers){check(id(l.id)&&!map.has(l.id)&&l.patch,'layer');const ceiling=l.ceilingY??Infinity;check(ceiling===Infinity||F(ceiling),'ceiling');map.set(l.id,{surface:createArcaSurface(l.patch,{decks:l.decks??[],waterY:l.waterY??-1e9}),ceiling});}
 function sample(layer,x,z,{height=0}={}){const l=map.get(layer);check(l&&F(x)&&F(z)&&F(height)&&height>=0,'sample layer');const floor=l.surface.sample(x,z);if(!floor||floor.kind==='water'||floor.y+height>l.ceiling)return null;return Object.freeze({...floor,layer,clearance:l.ceiling-floor.y});}
 for(const p of portals){check(id(p.id)&&!byPortal.has(p.id)&&map.has(p.from)&&map.has(p.to)&&p.from!==p.to&&v2(p.entry)&&v2(p.exit)&&F(p.radius)&&p.radius>0&&F(p.maxRise)&&p.maxRise>=0,'portal');const a=sample(p.from,...p.entry),b=sample(p.to,...p.exit);check(a&&b&&Math.abs(a.y-b.y)<=p.maxRise,'portal endpoint');byPortal.set(p.id,Object.freeze({...p,entry:Object.freeze([...p.entry]),exit:Object.freeze([...p.exit])}));}
 function trace(layer,from,to,{height=0,maxSlopeRad=Math.PI/4,maxStep=.45}={}){
  check(v2(from)&&v2(to)&&F(height)&&height>=0,'trace');const l=map.get(layer);check(l,'layer');
  // A01 analytically checks the continuous piecewise-planar floor against
  // a constant ceiling, including narrow peaks between endpoint samples.
  return l.surface.trace(from,to,{maxSlopeRad,maxStep,maxY:l.ceiling-height});
 }
 function transition(portalId,actor,{height=0}={}){
  const p=byPortal.get(portalId);if(!p||actor?.layer!==p.from||!v2(actor.position)||!F(height)||height<0||Math.hypot(actor.position[0]-p.entry[0],actor.position[1]-p.entry[1])>p.radius)return {ok:false,reason:'portal proximity'};
  const t=trace(p.from,actor.position,p.entry,{height});const out=sample(p.to,...p.exit,{height});if(!t.ok||!out)return {ok:false,reason:'portal clearance'};
  return {ok:true,layer:p.to,position:[...p.exit],y:out.y};
 }
 return Object.freeze({sample,trace,transition,portalIds:()=>[...byPortal.keys()].sort()});
}
