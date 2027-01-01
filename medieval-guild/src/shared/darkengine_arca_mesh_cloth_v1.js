// B08: multiple pinned vertices and an arbitrary constraint mesh. #365
// single-chain cloth remains unchanged. Deterministic fixed substeps, rollback
// on impossible contact/constraint; host owns renderer and triangle mesh.
const F=Number.isFinite,check=(v,m)=>{if(!v)throw RangeError(m);},vec=a=>Array.isArray(a)&&a.length===3&&Array.from(a).every(x=>F(x)&&Math.abs(x)<=1e6);
const sub=(a,b)=>a.map((v,i)=>v-b[i]),norm=a=>Math.hypot(...a),dot=(a,b)=>a.reduce((s,x,i)=>s+x*b[i],0);
export function createMeshCloth({vertices,edges,faces=[],pinWeights,substeps=4,iterations=12,maxStretch=.08}={}){
 check(Array.isArray(vertices)&&vertices.length>=3&&vertices.length<=4096&&Array.from(vertices).every(vec)&&Array.isArray(edges)&&edges.length>0&&edges.length<=24000&&Array.isArray(pinWeights)&&pinWeights.length===vertices.length&&Array.from(pinWeights).every(x=>F(x)&&x>=0&&x<=1)&&pinWeights.filter(x=>x===1).length>=2&&Number.isInteger(substeps)&&substeps>=1&&substeps<=16&&Number.isInteger(iterations)&&iterations>=1&&iterations<=64&&F(maxStretch)&&maxStretch>0&&maxStretch<=.5&&edges.length*iterations*substeps<=2000000&&Array.isArray(faces)&&faces.length<=16000,'mesh config');
 const pins=[...pinWeights],w=pins.map(x=>1-x),seen=new Set();
 const constraints=Array.from(edges).map(e=>{check(Array.isArray(e)&&e.length===2&&Array.from(e).every(x=>Number.isInteger(x)&&x>=0&&x<vertices.length)&&e[0]!==e[1],'edge');const [a,b]=[...e].sort((a,b)=>a-b),id=a+':'+b;check(!seen.has(id),'duplicate edge');seen.add(id);const length=norm(sub(vertices[a],vertices[b]));check(length>1e-7,'zero edge');return {a,b,length};}).sort((a,b)=>a.a-b.a||a.b-b.b);
 const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
 const faceKeys=new Set(),triangles=Array.from(faces).map(f=>{check(Array.isArray(f)&&f.length===3&&Array.from(f).every(i=>Number.isInteger(i)&&i>=0&&i<vertices.length)&&new Set(f).size===3,'face');const key=[...f].sort((a,b)=>a-b).join(':');check(!faceKeys.has(key),'duplicate face');faceKeys.add(key);check(norm(cross(sub(vertices[f[1]],vertices[f[0]]),sub(vertices[f[2]],vertices[f[0]])))>1e-10,'degenerate face');return [...f];});
 const segmentDistance=(x,a,b)=>{const d=sub(b,a),l=dot(d,d),t=l?Math.max(0,Math.min(1,dot(sub(x,a),d)/l)):0;return norm(sub(x,a.map((v,i)=>v+t*d[i])));};
 function triangleDistance(x,a,b,c){const u=sub(b,a),v=sub(c,a),n=cross(u,v),nn=dot(n,n);if(nn>1e-20){const w=sub(x,a),k=dot(w,n)/nn,p=w.map((y,i)=>y-k*n[i]),uv=dot(u,v),uu=dot(u,u),vv=dot(v,v),den=uu*vv-uv*uv;const s=(dot(p,u)*vv-dot(p,v)*uv)/den,t=(dot(p,v)*uu-dot(p,u)*uv)/den;if(s>=0&&t>=0&&s+t<=1)return Math.abs(k)*Math.sqrt(nn);}
  return Math.min(segmentDistance(x,a,b),segmentDistance(x,b,c),segmentDistance(x,c,a));}
 let positions=vertices.map(v=>[...v]),vel=vertices.map(()=>[0,0,0]),revision=0,closed=false;
 const snapshot=()=>({revision,positions:positions.map(v=>[...v]),velocity:vel.map(v=>[...v])});
 function step(dt,{anchors,gravity=[0,-9.81,0],wind=[0,0,0],groundY=-Infinity,armor=[]}={}){
  if(closed)return {ok:false,reason:'disposed'};check(F(dt)&&dt>0&&dt<=.1&&Array.isArray(anchors)&&anchors.length===positions.length&&Array.from(anchors).every((v,i)=>pins[i]>0?vec(v):v===null||vec(v))&&vec(gravity)&&vec(wind)&&(F(groundY)||groundY===-Infinity)&&Array.isArray(armor)&&armor.length<=128&&Array.from(armor).every(s=>vec(s?.center)&&F(s.radius)&&s.radius>=0)&&positions.length*armor.length*substeps*iterations<=4000000,'cloth frame');
  const p=positions.map(v=>[...v]),v=vel.map(v=>[...v]),h=dt/substeps;
  const hard=i=>{if(pins[i]===1)p[i]=[...anchors[i]];};
  const project=i=>{if(!w[i])return;p[i][1]=Math.max(groundY,p[i][1]);for(const s of armor){const d=sub(p[i],s.center),l=norm(d);if(l<s.radius)p[i]=s.center.map((x,k)=>x+(l>1e-9?d[k]/l:(k===1?1:0))*s.radius);}};
  for(let tick=0;tick<substeps;tick++){
   const prev=p.map(x=>[...x]);for(let i=0;i<p.length;i++){if(w[i]){v[i]=v[i].map((x,k)=>x*.995+(gravity[k]+wind[k])*h);p[i]=p[i].map((x,k)=>x+v[i][k]*h);if(pins[i]>0){const alpha=1-Math.exp(-pins[i]*25*h);p[i]=p[i].map((x,k)=>x+(anchors[i][k]-x)*alpha);}}hard(i);}
   for(let k=0;k<iterations;k++){for(const c of constraints){const {a,b,length}=c,d=sub(p[b],p[a]),l=norm(d),sum=w[a]+w[b];if(l<1e-12||!sum)continue;const err=(l-length)/l;for(let j=0;j<3;j++){p[a][j]+=d[j]*err*w[a]/sum;p[b][j]-=d[j]*err*w[b]/sum;}}for(let i=0;i<p.length;i++){project(i);hard(i);}}
   for(let i=0;i<p.length;i++)v[i]=sub(p[i],prev[i]).map(x=>x/h);
  }
  const tolerance=1e-6;
  const unsafe=p.some((x,i)=>!vec(x)||!vec(v[i])||x[1]<groundY-tolerance||armor.some(s=>norm(sub(x,s.center))<s.radius-tolerance))||constraints.some(c=>{
   const a=p[c.a],b=p[c.b],d=sub(b,a),l=norm(d);if(Math.abs(l-c.length)>c.length*maxStretch)return true;
   return armor.some(s=>{const t=l?Math.max(0,Math.min(1,dot(sub(s.center,a),d)/(l*l))):0;return norm(sub(a.map((x,i)=>x+t*d[i]),s.center))<s.radius-tolerance;});
  });
  const faceHit=triangles.some(f=>armor.some(s=>triangleDistance(s.center,...f.map(i=>p[i]))<s.radius-tolerance));
  if(unsafe||faceHit)return {ok:false,reason:'constraint-or-contact',visible:false,revision};
  positions=p;vel=v;revision++;return {ok:true,visible:true,...snapshot()};
 }
 return Object.freeze({step,snapshot,dispose(){if(closed)return false;closed=true;positions=[];vel=[];return true;}});
}
