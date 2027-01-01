// Sampled heightfield query in local east/up/south metres. Not mesh CCD.
export function sweepTerrain(start,end,heightAt,{spacing=1,maxSamples=4096}={}){
 const valid=v=>Array.isArray(v)&&v.length===3&&Array.from(v).every(Number.isFinite);
 if(!valid(start)||!valid(end)||typeof heightAt!=='function'||!Number.isFinite(spacing)||spacing<=0||!Number.isSafeInteger(maxSamples)||maxSamples<2||maxSamples>65536)throw new RangeError('terrain sweep');
 const delta=end.map((v,i)=>v-start[i]);
 const steps=Math.max(1,Math.ceil(Math.hypot(...delta)/spacing));
 if(!Number.isFinite(steps)||steps+1>maxSamples)return Object.freeze({status:'unresolved',reason:'budget'});
 function sample(t){
  const point=start.map((v,i)=>v+delta[i]*t);
  const height=heightAt(point[0],point[2]);
  return Number.isFinite(height)?{point,gap:point[1]-height}:null;
 }
 let previous=0;
 for(let i=0;i<=steps;i++){
  const t=i/steps,s=sample(t);
  if(!s)return Object.freeze({status:'unresolved',reason:'missing terrain'});
  if(s.gap<=0){
   let lo=previous,hi=t;
   for(let j=0;j<16&&hi>lo;j++){
    const mid=(lo+hi)/2,m=sample(mid);
    if(!m)return Object.freeze({status:'unresolved',reason:'missing terrain'});
    if(m.gap<=0)hi=mid;else lo=mid;
   }
   const hit=sample(hi);
   if(!hit)return Object.freeze({status:'unresolved',reason:'missing terrain'});
   return Object.freeze({status:'hit',fraction:hi,point:Object.freeze(hit.point),initialOverlap:i===0&&s.gap<0});
  }
  previous=t;
 }
 return Object.freeze({status:'clear',sampled:true});
}
