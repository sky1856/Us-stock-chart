// A01/A05. Metres, X east/Y up/Z south. Collision and renderer share deck triangles.
const F=Number.isFinite, EPS=1e-9;
const vec=(v,n)=>Array.isArray(v)&&v.length===n&&Array.from(v).every(F);
const cross=(a,b)=>a[0]*b[1]-a[1]*b[0];
const diff=(a,b)=>a.map((x,i)=>x-b[i]);
const xy=p=>[p[0],p[2]];
const freeze=Object.freeze;
const check=(ok,name)=>{if(!ok)throw new RangeError(name);};
function triangle(id,kind,vertices){
 check(vertices.length===3&&vertices.every(v=>vec(v,3)),'triangle');
 const [a,b,c]=vertices.map(v=>freeze([...v])),u=diff(xy(b),xy(a)),v=diff(xy(c),xy(a)),det=cross(u,v);
 check(Math.abs(det)>EPS,'degenerate triangle');
 const dx=((b[1]-a[1])*v[1]-(c[1]-a[1])*u[1])/det,dz=(u[0]*(c[1]-a[1])-v[0]*(b[1]-a[1]))/det;
 const len=Math.hypot(dx,1,dz);
 return {id,kind,vertices:[a,b,c],normal:freeze([-dx/len,1/len,-dz/len]),slopeRad:Math.atan(Math.hypot(dx,dz)),
  y:(x,z)=>a[1]+dx*(x-a[0])+dz*(z-a[2]),
  contains(x,z){let t=diff([x,z],xy(a));const m=cross(t,v)/det,n=cross(u,t)/det;return m>=-EPS&&n>=-EPS&&m+n<=1+EPS;}};
}
export function createArcaSurface(patch,{decks=[],waterY=-6}={}){
 const {width,spacing,points}=patch??{};
 check(Number.isInteger(width)&&width>=2&&width<=1025&&F(spacing)&&spacing>0&&points?.length===width*width*3&&F(waterY),'patch');
 const origin=[points[0],points[2]],size=(width-1)*spacing;
 check(vec(origin,2)&&F(size)&&decks.length<=20000,'surface bounds');
 const heights=Array.from({length:width*width},(_,i)=>points[i*3+1]);check(heights.every(F),'height');
 for(let j=0;j<width;j++)for(let i=0;i<width;i++){const k=(i+j*width)*3;check(Math.abs(points[k]-(origin[0]+i*spacing))<1e-5&&Math.abs(points[k+2]-(origin[1]+j*spacing))<1e-5,'grid');}
 const ds=decks.map(d=>triangle(d.id,'deck',d.vertices));
 const vertex=(i,j)=>[origin[0]+i*spacing,heights[i+j*width],origin[1]+j*spacing];
 function ground(x,z){
  const X=(x-origin[0])/spacing,Z=(z-origin[1])/spacing;
  if(X<0||Z<0||X>width-1||Z>width-1)return null;
  const i=Math.min(width-2,Math.floor(X)),j=Math.min(width-2,Math.floor(Z)),a=vertex(i,j),b=vertex(i+1,j),c=vertex(i,j+1),d=vertex(i+1,j+1);
  return triangle('ground:'+i+':'+j,'land',X-i+Z-j<=1?[a,c,b]:[b,c,d]);
 }
 function candidates(x,z){const g=ground(x,z);return g?[g,...ds.filter(d=>d.contains(x,z))]:[];}
 function top(cs,x,z){return cs.reduce((a,b)=>!a||b.y(x,z)>a.y(x,z)+EPS||Math.abs(b.y(x,z)-a.y(x,z))<=EPS&&b.kind==='deck'&&a.kind!=='deck'?b:a,null);}
 function sample(x,z){check(F(x)&&F(z),'point');const s=top(candidates(x,z),x,z);if(!s)return null;const y=s.y(x,z);
  if(y<waterY)return freeze({kind:'water',id:'water',y:waterY,normal:freeze([0,1,0]),slopeRad:0});
  return freeze({kind:s.kind,id:s.id,y,normal:s.normal,slopeRad:s.slopeRad});
 }
 function trace(from,to,{maxSlopeRad=Math.PI/4,maxStep=.45,maxY=Infinity}={}){
  check(vec(from,2)&&vec(to,2)&&F(maxSlopeRad)&&maxSlopeRad>=0&&maxSlopeRad<Math.PI/2&&F(maxStep)&&maxStep>=0&&(F(maxY)||maxY===Infinity),'trace');
  const d=diff(to,from);check(d.every(F),'trace extent');const at=t=>[from[0]+d[0]*t,from[1]+d[1]*t];const ts=[0,1];
  const add=t=>{if(F(t)&&t>0&&t<1)ts.push(t);};
  // Every terrain triangle edge: x, z, and x+z lattice lines.
  for(let i=0;i<width;i++){add((origin[0]+i*spacing-from[0])/d[0]);add((origin[1]+i*spacing-from[1])/d[1]);}
  for(let i=0;i<=2*(width-1);i++)add((origin[0]+origin[1]+i*spacing-from[0]-from[1])/(d[0]+d[1]));
  for(const deck of ds)for(let i=0;i<3;i++){const a=xy(deck.vertices[i]),b=xy(deck.vertices[(i+1)%3]),e=diff(b,a),den=cross(d,e);
   if(Math.abs(den)>EPS){const w=diff(a,from),u=cross(w,d)/den;if(u>=-EPS&&u<=1+EPS)add(cross(w,e)/den);}
   else if(Math.abs(cross(diff(a,from),d))<=EPS){const v=Math.abs(d[0])>=Math.abs(d[1])?0:1;add((a[v]-from[v])/d[v]);add((b[v]-from[v])/d[v]);}
  }
  const sorted=[...new Set(ts)].sort((a,b)=>a-b);
  const stop=(t,reason)=>freeze({ok:false,t,reason});
  const invalid=s=>!s?'boundary':s.kind==='water'?'water':s.y>maxY+EPS?'clearance':s.slopeRad>maxSlopeRad?'slope':null;
  let prev=sample(...from);let bad=invalid(prev);if(bad)return stop(0,bad);
  for(let i=1;i<sorted.length;i++){
   const lo=sorted[i-1],hi=sorted[i];if(hi-lo<1e-13)continue;
   const a=at(lo),b=at(hi),m=at((lo+hi)/2),cs=candidates(...m);
   if(!cs.length)return stop(lo,'boundary');
   // Within this interval each candidate plane is linear. Split at crossings.
   const cuts=[lo,hi];for(let j=0;j<cs.length;j++)for(let k=j+1;k<cs.length;k++){
    const A=cs[j].y(...a)-cs[k].y(...a),B=cs[j].y(...b)-cs[k].y(...b);if(A*B<0)cuts.push(lo+(hi-lo)*A/(A-B));
   }
   cuts.sort((a,b)=>a-b);
   for(let j=1;j<cuts.length;j++){
    const l=cuts[j-1],h=cuts[j],s=top(cs,...at((l+h)/2)),y0=s.y(...at(l)),y1=s.y(...at(h));
    if(y0<waterY-EPS)return stop(l,'water');
    if(y0>maxY+EPS)return stop(l,'clearance');
    if(s.slopeRad>maxSlopeRad)return stop(l,'slope');
    if(Math.abs(y0-prev.y)>maxStep+EPS)return stop(l,'step');
    if(y1<waterY-EPS)return stop(l+(h-l)*Math.max(0,Math.min(1,(y0-waterY)/(y0-y1))),'water');
    if(y1>maxY+EPS)return stop(l+(h-l)*Math.max(0,Math.min(1,(maxY-y0)/(y1-y0))),'clearance');
    prev={y:y1};
   }
  }
  const end=sample(...to);bad=invalid(end);if(bad)return stop(1,bad);
  if(Math.abs(end.y-prev.y)>maxStep+EPS)return stop(1,'step');
  return freeze({ok:true,t:1,reason:null});
 }
 return freeze({sample,trace});
}
// M01 route input -> one shared geometric ribbon, no separate invisible collision mesh.
// Reject reversals and unbounded mitres; foundation overlap reported conservatively.
export function buildArcaRoads({siteId,nodes,edges}, {buildings=[]}={}){
 check(typeof siteId==='string'&&Array.isArray(nodes)&&Array.isArray(edges),'network');
 const ids=new Map();for(const n of nodes){check(typeof n.id==='string'&&!ids.has(n.id)&&F(n.x)&&F(n.z),'node');ids.set(n.id,n);}
 const seen=new Set(),positions=[],indices=[],decks=[],conflicts=[],junctions=new Map();
 for(const e of edges){
  check(typeof e.id==='string'&&!seen.has(e.id)&&ids.has(e.from)&&ids.has(e.to)&&['road','bridge'].includes(e.kind)&&F(e.width)&&e.width>0&&e.width<=100&&Array.isArray(e.points)&&e.points.length>=2&&e.points.every(p=>vec(p,3)),'edge');
  seen.add(e.id);const ps=e.points.map(p=>[...p]);const from=ids.get(e.from),to=ids.get(e.to);
  check(Math.hypot(ps[0][0]-from.x,ps[0][2]-from.z)<1e-5&&Math.hypot(ps.at(-1)[0]-to.x,ps.at(-1)[2]-to.z)<1e-5,'endpoint');
  const normals=ps.slice(1).map((p,i)=>{const dx=p[0]-ps[i][0],dz=p[2]-ps[i][2],l=Math.hypot(dx,dz);check(l>EPS,'duplicate route point');return [-dz/l,dx/l];});
  const base=positions.length/3;
  for(let i=0;i<ps.length;i++){const a=normals[Math.max(0,i-1)],b=normals[Math.min(i,normals.length-1)],sum=[a[0]+b[0],a[1]+b[1]],l=Math.hypot(...sum);check(l>EPS,'reversal');
   const u=sum.map(x=>x/l),den=u[0]*b[0]+u[1]*b[1];check(den>=.25,'sharp turn');
   const off=u.map(x=>x*e.width/(2*den));for(const sign of [-1,1])positions.push(ps[i][0]+sign*off[0],ps[i][1],ps[i][2]+sign*off[1]);}
  for(const [node,start] of [[e.from,base],[e.to,base+2*(ps.length-1)]]){
   if(!junctions.has(node))junctions.set(node,[]);junctions.get(node).push([start,start+1]);
  }
  for(let i=0;i<ps.length-1;i++)for(const tri of [[0,1,2],[1,3,2]]){const idx=tri.map(v=>base+i*2+v),vertices=idx.map(j=>positions.slice(j*3,j*3+3));triangle(e.id,'deck',vertices);indices.push(...idx);decks.push(freeze({id:e.id,vertices:freeze(vertices.map(freeze))}));
   const xmin=Math.min(...vertices.map(p=>p[0])),xmax=Math.max(...vertices.map(p=>p[0])),zmin=Math.min(...vertices.map(p=>p[2])),zmax=Math.max(...vertices.map(p=>p[2]));
   for(const b of buildings)if(F(b.x)&&F(b.z)&&F(b.r)&&b.x+b.r>=xmin&&b.x-b.r<=xmax&&b.z+b.r>=zmin&&b.z-b.r<=zmax)conflicts.push(freeze({edge:e.id,building:b.id}));}
 }
 // At level-compatible shared nodes, fill the gap between ribbon endpoints.
 // This does not construct a grade-separated intersection or merge UVs.
 for(const [id,pairs] of junctions){
  if(pairs.length<2)continue;const node=ids.get(id),all=pairs.flat(),pts=all.map(i=>positions.slice(i*3,i*3+3));
  if(Math.max(...pts.map(p=>p[1]))-Math.min(...pts.map(p=>p[1]))>1e-6){conflicts.push(freeze({node:id,reason:'junction-height-mismatch'}));continue;}
  const ring=[...new Map(all.map(i=>[positions.slice(i*3,i*3+3).map(v=>Math.round(v*1e6)).join(','),i])).values()];
  if(ring.length<3)continue;
  ring.sort((a,b)=>Math.atan2(positions[a*3+2]-node.z,positions[a*3]-node.x)-Math.atan2(positions[b*3+2]-node.z,positions[b*3]-node.x));
  const center=positions.length/3;positions.push(node.x,pts[0][1],node.z);
  for(let i=0;i<ring.length;i++){
   const idx=[center,ring[(i+1)%ring.length],ring[i]],vertices=idx.map(j=>positions.slice(j*3,j*3+3));
   if(Math.abs(cross(diff(xy(vertices[1]),xy(vertices[0])),diff(xy(vertices[2]),xy(vertices[0]))))<=EPS)continue;
   indices.push(...idx);decks.push(freeze({id:'junction:'+id,vertices:freeze(vertices.map(freeze))}));
   const xmin=Math.min(...vertices.map(p=>p[0])),xmax=Math.max(...vertices.map(p=>p[0])),zmin=Math.min(...vertices.map(p=>p[2])),zmax=Math.max(...vertices.map(p=>p[2]));
   for(const b of buildings)if(F(b.x)&&F(b.z)&&F(b.r)&&b.x+b.r>=xmin&&b.x-b.r<=xmax&&b.z+b.r>=zmin&&b.z-b.r<=zmax)conflicts.push(freeze({edge:'junction:'+id,building:b.id}));
  }
 }
 return freeze({siteId,positions:freeze(positions),indices:freeze(indices),decks:freeze(decks),conflicts:freeze(conflicts)});
}
