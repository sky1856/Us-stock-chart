// B02: interstellar coordinates; #1037 remains authoritative for local
// body-fixed conversion. BigInt sectors are serialized as canonical strings.
const SIZE=1048576,HALF=SIZE/2,MAX_OFFSET=SIZE*1e6;
const ok=(x,m)=>{if(!x)throw RangeError(m);};
const ints=/^(0|-?[1-9][0-9]{0,59})$/;
const vec=a=>Array.isArray(a)&&a.length===3&&Array.from(a).every(Number.isFinite);
function parseCell(v){ok(typeof v==='string'&&ints.test(v),'sector');return BigInt(v);}
export function normalizeWorldPoint(point){
 ok(Array.isArray(point?.cell)&&point.cell.length===3&&vec(point.offset)&&point.offset.every(x=>Math.abs(x)<=MAX_OFFSET),'point');
 const cell=[],offset=[];
 for(let i=0;i<3;i++){const c=parseCell(point.cell[i]),x=point.offset[i],carry=Math.floor((x+HALF)/SIZE),n=(c+BigInt(carry)).toString();ok(ints.test(n),'sector overflow');cell.push(n);offset.push(x-carry*SIZE||0);}
 return Object.freeze({cell:Object.freeze(cell),offset:Object.freeze(offset)});
}
export function translateWorldPoint(point,delta){const p=normalizeWorldPoint(point);ok(vec(delta)&&delta.every(x=>Math.abs(x)<=MAX_OFFSET-HALF),'delta');return normalizeWorldPoint({cell:p.cell,offset:p.offset.map((x,i)=>x+delta[i])});}
export function relativeWorldPoint(point,origin,{maxDistance=1e8}={}){
 const p=normalizeWorldPoint(point),o=normalizeWorldPoint(origin);ok(Number.isFinite(maxDistance)&&maxDistance>0&&maxDistance<=1e9,'render range');
 const lim=BigInt(Math.ceil(maxDistance/SIZE)+1),out=[];
 for(let i=0;i<3;i++){const d=BigInt(p.cell[i])-BigInt(o.cell[i]);if(d>lim||d<-lim)return null;out.push(Number(d)*SIZE+p.offset[i]-o.offset[i]);}
 return Math.hypot(...out)<=maxDistance?Object.freeze(out):null;
}
export function createRenderOrigin(initial,{maxDistance=1e8,rebaseDistance=10000}={}){
 let origin=normalizeWorldPoint(initial),generation=0;ok(Number.isFinite(rebaseDistance)&&rebaseDistance>0&&rebaseDistance<maxDistance,'rebase range');relativeWorldPoint(origin,origin,{maxDistance});
 return Object.freeze({
  update(camera,expectedGeneration=generation){if(expectedGeneration!==generation)return {ok:false,reason:'stale-generation'};const c=normalizeWorldPoint(camera),d=relativeWorldPoint(c,origin,{maxDistance});if(d&&Math.hypot(...d)<=rebaseDistance)return {ok:true,changed:false,generation,origin};
   // The authoritative world point does not change; host reprojects all objects.
   origin=c;generation++;return {ok:true,changed:true,generation,origin};},
  project(point,expectedGeneration=generation){if(expectedGeneration!==generation)return {ok:false,reason:'stale-generation'};const offset=relativeWorldPoint(point,origin,{maxDistance});return {ok:offset!==null,offset,generation};},
  state:()=>({origin,generation})
 });
}
export const WORLD_SECTOR_METERS=SIZE;
