// Analytic swept point vs reference sphere; not terrain mesh or rigid-body solver.
export function sweepSurface(start,end,radius){
 const valid=v=>Array.isArray(v)&&v.length===3&&Array.from(v).every(Number.isFinite);
 if(!valid(start)||!valid(end)||!Number.isFinite(radius)||radius<=0||radius>1e8||[...start,...end].some(x=>Math.abs(x)>1e10))throw new RangeError('contact input');
 const d=end.map((x,i)=>x-start[i]);
 const dot=(a,b)=>a.reduce((s,x,i)=>s+x*b[i],0);
 const a=dot(d,d),b=dot(start,d),c=(Math.hypot(...start)-radius)*(Math.hypot(...start)+radius);
 if(c<=0)return Object.freeze({hit:true,fraction:0,initialOverlap:c<0});
 if(a===0||b>=0)return Object.freeze({hit:false});
 const disc=b*b-a*c;
 if(disc<0)return Object.freeze({hit:false});
 const t=c/(-b+Math.sqrt(disc));
 if(t<0||t>1)return Object.freeze({hit:false});
 const point=start.map((x,i)=>x+d[i]*t),length=Math.hypot(...point);
 return Object.freeze({hit:true,fraction:t,initialOverlap:false,point:Object.freeze(point),normal:Object.freeze(point.map(x=>x/length))});
}
