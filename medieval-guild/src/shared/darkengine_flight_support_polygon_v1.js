// Static projected COM diagnostic, not a dynamic balance controller.
export function supportPolygon(contacts,center){
 const valid=p=>Array.isArray(p)&&p.length===2&&Array.from(p).every(x=>Number.isFinite(x)&&Math.abs(x)<=1e6);
 if(!Array.isArray(contacts)||contacts.length>256||!Array.from(contacts).every(valid)||!valid(center))throw new RangeError('support polygon');
 const pts=contacts.map(p=>[...p]).sort((a,b)=>a[0]-b[0]||a[1]-b[1]).filter((p,i,a)=>!i||p[0]!==a[i-1][0]||p[1]!==a[i-1][1]);
 const cross=(a,b,c)=>(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]);
 function half(list){const h=[];for(const p of list){while(h.length>=2&&cross(h.at(-2),h.at(-1),p)<=0)h.pop();h.push(p);}return h;}
 const hull=pts.length<3?pts:half(pts).slice(0,-1).concat(half([...pts].reverse()).slice(0,-1));
 const polygon=Object.freeze(hull.map(p=>Object.freeze(p)));
 if(hull.length<3)return Object.freeze({stable:false,margin:null,polygon});
 let margin=Infinity;
 for(let i=0;i<hull.length;i++){const a=hull[i],b=hull[(i+1)%hull.length];margin=Math.min(margin,cross(a,b,center)/Math.hypot(b[0]-a[0],b[1]-a[1]));}
 return Object.freeze({stable:margin>0,margin,polygon});
}
