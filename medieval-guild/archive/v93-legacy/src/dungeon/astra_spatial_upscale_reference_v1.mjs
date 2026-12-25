// Four-tap spatial reference, linear RGB normalized to [0,1].
export function upscaleSample({corners,x,y,edgeStrength=1,sharpen=0}){
 if(!Array.isArray(corners)||corners.length!==4||!Array.from(corners).every(c=>Array.isArray(c)&&c.length===3&&Array.from(c).every(v=>Number.isFinite(v)&&v>=0&&v<=1))||![x,y,edgeStrength,sharpen].every(v=>Number.isFinite(v)&&v>=0&&v<=1))throw TypeError('invalid sample');
 const w=[(1-x)*(1-y),x*(1-y),(1-x)*y,x*y];
 const l=corners.map(c=>.2126*c[0]+.7152*c[1]+.0722*c[2]);
 const gx=Math.abs(l[1]-l[0])+Math.abs(l[3]-l[2]),gy=Math.abs(l[2]-l[0])+Math.abs(l[3]-l[1]);
 // Sharpen interpolation coordinate across dominant contrast direction.
 const curve=t=>t*t*(3-2*t);
 const interior=16*x*(1-x)*y*(1-y);
 const ax=x+interior*edgeStrength*Math.max(0,(gx-gy)/2)*(curve(x)-x);
 const ay=y+interior*edgeStrength*Math.max(0,(gy-gx)/2)*(curve(y)-y);
 const a=edgeStrength===0?w:[(1-ax)*(1-ay),ax*(1-ay),(1-ax)*ay,ax*ay];
 return [0,1,2].map(i=>{
 const s=corners.map(c=>c[i]),v=s.reduce((sum,c,j)=>sum+c*a[j],0),mean=s.reduce((p,c)=>p+c,0)/4;
 return Math.max(Math.min(...s),Math.min(Math.max(...s),v+interior*sharpen*(v-mean)));
 });
}
