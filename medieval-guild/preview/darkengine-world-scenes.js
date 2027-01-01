// Original procedural Arca environment. No network requests or shared GPU cache.
import * as T from 'three';
import {planTerrainLOD} from 'de-tiles';
import {selectLodLevel,extractFrustumPlanes,sphereInFrustumPlanes} from 'de-lod';
import {buildLandingPatch,createTileMeshPlan,planDistricts,createDistrictLOD,WATER_Y} from 'de-surface';
import {createDarkEngineAtmosphere} from 'de-sky';
import {createWalker} from 'de-drive';
import {createWalkerRig} from 'de-rig';
const TAU=2*Math.PI,{sin,cos,max,min,floor,pow}=Math;
const V=(x=0,y=0,z=0)=>new T.Vector3(x,y,z);
const clamp=(n,a=0,b=1)=>min(b,max(a,n));
const rand=seed=>()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
export const ports=Object.freeze([
  ['vesper','planet0','일몰 왕도',13,21,6380000,121],
  ['rill','planet3','월광 부두',-9,-48,5810000,192],
  ['iris','planet4','해협 요새',27,78,7050000,63],
  ['north','planet6','북천 관측소',19,110,4630000,218],
  ['dawn','planet7','은빛 항구',3,-119,6900000,486],
  ['lyre','planet9','화음의 탑',-21,0,4760000,532],
  ['haven','planet10','산호 관문',11,-75,6540000,693]
].map(([id,planet,city,latitude,longitude,radius,seed])=>Object.freeze({id,planet,city,latitude,longitude,radius,seed})));
const step=()=>new Promise(r=>setTimeout(r,0));
function alive(s){if(s.aborted)throw new DOMException('cancelled','AbortError');}
function field(seed){
  const rng=rand(seed),v=Float32Array.from({length:65536},rng);
  const at=(a,b)=>v[(a&255)|((b&255)<<8)];
  return (x,y,period=256)=>{
    let i=floor(x),j=floor(y);
    x-=i;y-=j;x*=x*(3-2*x);y*=y*(3-2*y);
    const k=(i+1)&(period-1);i&=period-1;
    return (at(i,j)*(1-x)+at(k,j)*x)*(1-y)+(at(i,j+1)*(1-x)+at(k,j+1)*x)*y;
  };
}
function canvas(w,h){
  const el=document.createElement('canvas');el.width=w;el.height=h;
  return el.getContext('2d');
}
function halo(c,x,y,r,color){
  const g=c.createRadialGradient(x,y,0,x,y,r);
  g.addColorStop(0,color);g.addColorStop(1,'rgba(0,0,0,0)');
  c.fillStyle=g;c.fillRect(x-r,y-r,2*r,2*r);
}
function deepSky(env){
  const c=canvas(1536,1024),f=field(48571),rng=rand(791);
  const low=canvas(512,342),im=low.createImageData(512,342);
  for(let j=0;j<342;j++)for(let i=0;i<512;i++){
    let x=i/147,y=j/147;
    const warp=f(x*2,y*2)*.42+f(x*6,y*6)*.14;
    const d=y+x*.5+warp-2.07;
    const fog=f(x*3,y*3)*.45+f(x*8,y*8)*.31+f(x*21,y*21)*.14+f(x*70,y*70)*.1;
    const neb=pow(fog,2)*Math.exp(-d*d*4),pink=.5+.5*sin(x*3+y*2);
    const index=(j*512+i)*4;
    im.data.set([3+neb*(35+pink*101),8+neb*(66+56*(1-pink)),19+neb*181,255],index);
  }
  low.putImageData(im,0,0);
  c.drawImage(low.canvas,0,0,c.canvas.width,c.canvas.height);
  c.globalCompositeOperation='lighter';
  for(let i=0;i<4900;i++){
    const x=rng()*1536,y=rng()*1024,r=pow(rng(),6);
    c.fillStyle='rgba(205,225,255,'+(.13+r*.81)+')';
    c.fillRect(x,y,.55+r,.55+r);
    if(r>.956)halo(c,x,y,3+rng()*5,'rgba(119,190,255,.46)');
  }
  const tex=env.take(new T.CanvasTexture(c.canvas));tex.colorSpace=T.SRGBColorSpace;
  // Use scene-owned screen and glow planes so all geometry can be released
  // without touching Three's shared background or sprite buffers.
  const uvScale={value:new T.Vector2(1,1)};
  env.cropSky=aspect=>uvScale.value.set(min(1,aspect/1.5),min(1,1.5/aspect));
  const bg=env.mesh(new T.PlaneGeometry(2,2),new T.ShaderMaterial({
    uniforms:{starfield:{value:tex},uvScale},
    vertexShader:'varying vec2 st;void main(){st=uv;gl_Position=vec4(position.xy,1.,1.);}',
    fragmentShader:`varying vec2 st;uniform sampler2D starfield;uniform vec2 uvScale;
      void main(){gl_FragColor=texture2D(starfield,(st-.5)*uvScale+.5);
        #include <colorspace_fragment>
      }`,depthWrite:false
  }));
  bg.frustumCulled=false;bg.renderOrder=9000;
}
function glowTexture(env){
  const c=canvas(128,128);
  c.globalCompositeOperation='lighter';
  halo(c,64,64,64,'rgba(255,255,255,.18)');
  halo(c,64,64,25,'rgba(255,255,255,.48)');halo(c,64,64,11,'white');
  return env.take(new T.CanvasTexture(c.canvas));
}
function flare(e,tex,color,size,p){
  const obj=e.mesh(new T.PlaneGeometry(1,1),new T.MeshBasicMaterial({
    color,map:tex,transparent:true,depthWrite:false,blending:T.AdditiveBlending}));
  obj.position.copy(p);obj.scale.setScalar(size);
  obj.onBeforeRender=(_,scene,camera)=>{obj.quaternion.copy(camera.quaternion);obj.updateMatrixWorld();};
  return obj;
}
function path(env,points,color,opacity=1){
  const g=env.take(new T.BufferGeometry().setFromPoints(points));
  const m=env.take(new T.LineBasicMaterial({color,opacity,transparent:true,depthWrite:false}));
  const obj=new T.Line(g,m);env.scene.add(obj);return obj;
}
function cluster(e){
  deepSky(e);
  const {sky,scene}=e;
  const selected=sky.systems.find(s=>s.id===e.site.system);
  const points=new Map(),tex=glowTexture(e);
  // Convert only the cluster view to chart light years, relative to its center.
  const center=sky.systems.find(s=>s.id==='iris').pos;
  for(const star of sky.systems){
    const p=V(...star.pos).sub(V(...center));
    points.set(star.id,p);
    const hot=star===selected;
    const c=e.world.definition.factions.find(f=>f.id===star.owner).color;
    const ball=e.mesh(new T.SphereGeometry(hot?.113:.065,16,12),new T.MeshBasicMaterial({color:0xfff4dc}));
    ball.position.copy(p);
    flare(e,tex,c,hot?2.8:1.46,p);
    e.marks.push({label:star.name,point:p,id:star.id,hot});
  }
  for(const l of sky.lanes){
    const hot=l.a===selected.id||l.b===selected.id;
    path(e,[points.get(l.a),points.get(l.b)],l.blocked||l.status==='war'?0xff6650:hot?0xf0c583:0x95ccd8,hot?.89:.38);
  }
  for(const r of [1.6,3.2,4.8])path(e,Array.from({length:161},(_,i)=>V(r*cos(TAU*i/160),r*sin(TAU*i/160),-.94)),0x82a8c5,.13);
  return (view,aspect)=>{
    const [a,b,z]=view;
    e.orbit(V(),(max(10.8,17/aspect))*z,clamp(a,-1.17,1.17),clamp(b,-.64,.64),.08,130);
  };
}

// Periodic longitude, layered height, cloud and night emission channels.
// Yield between strips so cancelled high-detail images are never uploaded.
async function bakeGlobe(e){
  const w=e.low?768:1536,h=w/2;
  const bytes=new Uint8Array(w*h*4),n=field(e.port.seed),rng=rand(e.port.seed*2);
  function fb(x,y,k){
    let v=0,a=.515;
    for(let j=0;j<6;j++){
      v+=a*n(x*k,y*k,k);
      k*=2;a*=.506;
    }
    return v;
  }
  const cx=.5+e.site.longitude/360,cy=.5+e.site.latitude/180;
  for(let j=0;j<h;j++){
    if(j%48===0){await step();alive(e.signal);}
    const v=(j+.5)/h;
    for(let i=0;i<w;i++){
      const u=(i+.5)/w;
      const a=n(4*u,v*4,4)-.5,b=n(8*u,v*6,8)-.5;
      const dx=Math.min(Math.abs(u-cx),1-Math.abs(u-cx)),dy=v-cy;
      const inland=.123*Math.exp(-480*(dx*dx+dy*dy));
      const terrain=fb(u+.097*b,v*.56+.091*a,8)*.78+.13*n(u*4,v*2+15,4)+.065*fb(u,v*.5,64)+inland;
      const twist=n(8*u,v*7+8,8)-.5;
      const vapor=fb(u+.08*twist+.026*sin(v*21),v*.72+.09*b+3,16);
      const k=(j*w+i)*4;
      bytes[k]=255*clamp(terrain);
      bytes[k+1]=255*clamp((vapor-.485)*3.6);
      bytes[k+2]=255*clamp((terrain-.508)*90)*clamp((.61-terrain)*13)*pow(rng(),12);
      bytes[k+3]=255*clamp(.34+.46*n(u*128,v*80,128)+.2*rng());
    }
  }
  const map=e.take(new T.DataTexture(bytes,w,h,T.RGBAFormat));
  map.wrapS=T.RepeatWrapping;
  map.minFilter=T.LinearMipmapLinearFilter;map.magFilter=T.LinearFilter;map.generateMipmaps=true;map.needsUpdate=true;
  return map;
}
const vertex=`varying vec3 nrm;
varying vec3 pos;
void main(){
  vec4 p=modelMatrix*vec4(position,1.);
  nrm=normalize(mat3(modelMatrix)*normal);pos=p.xyz;
  gl_Position=projectionMatrix*viewMatrix*p;
}`;
const planetFrag=`varying vec3 nrm;
varying vec3 pos;
uniform sampler2D map;
uniform vec3 lightDir;
uniform vec3 sea;
uniform float clock;
const float PI=3.14159265;
void main(){
  vec3 n=normalize(nrm),eye=normalize(cameraPosition-pos);
  vec2 coord=vec2(.5+atan(n.x,n.z)/(2.*PI),.5+asin(clamp(n.y,-1.,1.))/PI);
  vec4 data=texture2D(map,coord);
  float cloud=texture2D(map,coord+vec2(clock,0.)).g;
  float h=data.r+.025*(data.a-.59);
  float land=smoothstep(.489,.506,h);
  float shore=smoothstep(.407,.5,h);
  vec3 ocean=mix(vec3(.005,.042,.105),sea,shore);
  vec3 biome=mix(vec3(.47,.365,.182),vec3(.046,.182,.115),smoothstep(.482,.568,h));
  biome=mix(biome,vec3(.55,.424,.28),smoothstep(.56,.711,h));
  biome=mix(biome,vec3(.86,.87,.8),smoothstep(.707,.77,h));
  vec3 albedo=mix(ocean,biome*data.a*1.52,land);
  float ice=smoothstep(.88,1.04,abs(n.y)+.3*(h-.5));
  albedo=mix(albedo,vec3(.8,.9,.97),ice);
  vec3 sun=normalize(lightDir);
  float x=dot(n,sun);
  float riser=clamp((dFdx(h)*-.95+dFdy(h)*.63)*19.,-.34,.32);
  float daylight=smoothstep(-.125,.19,x);
  float spark=pow(max(0.,dot(reflect(-sun,n),eye)),75.);
  vec3 sunlit=albedo*(.18+max(0.,x)*1.38)*(1.+riser*land);
  sunlit+=vec3(1.,.91,.72)*spark*(1.-land)*.67;
  vec3 night=albedo*.068+vec3(.8,.394,.118)*data.b*(1.-ice)*1.8;
  vec3 c=mix(night,sunlit,daylight);
  c=mix(c,vec3(.75,.86,.97)*(.039+daylight*(.38+.65*max(0.,x))),cloud*.90);
  float edge=pow(1.-max(dot(eye,n),0.),3.7);
  c+=vec3(.14,.55,1.)*(edge*(.22+daylight*1.5)+.023*daylight);
  c+=vec3(.98,.43,.18)*exp(-abs(x)*22.)*pow(1.-abs(dot(n,eye)),1.8)*.54;
  gl_FragColor=vec4(c,1.);
  #include <colorspace_fragment>
}`;
const outer=`varying vec3 nrm;
varying vec3 pos;
uniform vec3 lightDir;
void main(){
  vec3 n=normalize(nrm),v=normalize(cameraPosition-pos);
  float q=abs(dot(n,v));
  float rim=pow(clamp(q/.43,0.,1.),4.)*(.3+.7*smoothstep(-.5,.6,dot(n,lightDir)));
  gl_FragColor=vec4(.1,.55,1.,rim);
  #include <colorspace_fragment>
}`;

async function planet(e){
  const map=await bakeGlobe(e);
  deepSky(e);
  const {site}=e,up=V(...site.frame.up);
  const light=up.clone().multiplyScalar(.34).addScaledVector(V(...site.frame.east),-.93)
    .addScaledVector(V(...site.frame.south),-.44).normalize();
  const sea=['#199997','#1d8298','#1d86a9','#20898b','#1e79b0','#159d94','#217b9b'][ports.indexOf(e.port)];
  const uniforms={map:{value:map},lightDir:{value:light},sea:{value:new T.Color(sea)},clock:{value:0}};
  const globe=e.mesh(new T.SphereGeometry(1,96,64),new T.ShaderMaterial({
    uniforms,vertexShader:vertex,fragmentShader:planetFrag
  }));
  globe.name='body';
  e.mesh(new T.SphereGeometry(1.085,96,64),new T.ShaderMaterial({
    uniforms,vertexShader:vertex,fragmentShader:outer,side:T.BackSide,transparent:true,
    blending:T.AdditiveBlending,depthWrite:false
  }));
  // Planet-local east and south vectors also place the orbital traffic.
  const U=V(...site.frame.east),S=V(...site.frame.south);
  const where=(a,r)=>up.clone().multiplyScalar(r*sin(a)).addScaledVector(U,r*cos(a)).addScaledVector(S,.32*r*cos(a)-.08);
  for(const r of [1.37,1.43,1.96])path(e,Array.from({length:201},(_,i)=>where(TAU*i/200,r)),r===1.43?0xf7d995:0x90c7e2,r===1.43?.46:.21);
  const tx=glowTexture(e);
  for(let j=0;j<4;j++){
    const a=.98+j*1.49+e.state.day*.007;
    const s=flare(e,tx,j===0?0xffd794:0x99e9fa,j===0?.155:.09,where(a,1.43));
    e.ticks.push(t=>s.position.copy(where(a+t*.015,1.43)));
  }
  const moon=e.mesh(new T.SphereGeometry(.117,40,26),
    new T.MeshStandardMaterial({color:0x919aaa,roughness:.88,metalness:.14,bumpMap:map,bumpScale:.0014}));
  moon.position.copy(U).multiplyScalar(1.86).addScaledVector(S,-.83).addScaledVector(up,-.45);
  const rim=new T.DirectionalLight(0xffedd8,3.7);rim.position.copy(light);
  e.scene.add(rim,new T.AmbientLight(0xa4cdff,.18));
  const pin=up.clone().multiplyScalar(1.014);
  e.marks.push({point:pin,label:e.port.city,hot:true,next:'city',normal:up});
  e.ticks.push(t=>uniforms.clock.value=t*.00034);
  return ([yaw,pitch,zoom],aspect)=>{
    const a=site.longitude*TAU/360-.33+yaw;
    const b=clamp(site.latitude*TAU/360-.18+pitch,-1.39,1.39);
    const dist=max(1.52,max(4.18,3.52/aspect)*zoom);
    e.orbit(V(),dist,a,b,.028,65);
  };
}

function lights(e,interior=false){
  const sun=new T.DirectionalLight(interior?0xffe6ca:0xffd9ac,interior?3.4:2.48);
  sun.position.set(-.62,.64,.36);
  e.scene.add(sun,new T.HemisphereLight(interior?0xc0dbff:0xfff1e0,0x687399,interior?1.45:1.79));
  const blue=new T.DirectionalLight(0x96dfff,interior?2.6:1.4);
  blue.position.set(.45,.34,-1);e.scene.add(blue);
  return sun;
}
// City and hangar detail is batched by primitive and surface type. Materials
// carry the per-instance color so individual towers do not need draw calls.
function shapes(e){
  const groups=new Map(),tmp=new T.Object3D(),color=new T.Color();
  function add(kind,paint,x,y,z,w,h,d,yaw=0,emissive=false,tilt=0,roll=0){
    const key=kind+(emissive?'lit':'mat');
    if(!groups.has(key))groups.set(key,{kind,emissive,items:[]});
    tmp.position.set(x,y,z);tmp.rotation.set(tilt,yaw,roll,'YXZ');tmp.scale.set(w,h,d);
    tmp.updateMatrix();groups.get(key).items.push([tmp.matrix.clone(),paint]);
  }
  function finish(){
    for(const {kind,emissive,items} of groups.values()){
      const g=e.take(kind==='box'?new T.BoxGeometry():
        kind==='round'?new T.CylinderGeometry(1,1,1,32):
        kind==='spire'?new T.CylinderGeometry(.08,1,1,12):
        kind==='vault'?new T.SphereGeometry(1,24,12,0,TAU,0,Math.PI/2):
        new T.CylinderGeometry(.78,1,1,8));
      const m=e.take(emissive?new T.MeshBasicMaterial():
        new T.MeshStandardMaterial({roughness:.52,metalness:.31,flatShading:kind!=='vault'}));
      const pack=e.take(new T.InstancedMesh(g,m,items.length));
      items.forEach(([matrix,paint],i)=>{
        pack.setMatrixAt(i,matrix);pack.setColorAt(i,color.setHex(paint));
      });
      e.scene.add(pack);
    }
    groups.clear();
  }
  return {add,finish};
}
function water(e){
  const t={value:0};
  const ocean=e.mesh(new T.PlaneGeometry(6000,6000),new T.ShaderMaterial({
    uniforms:{clock:t},vertexShader:vertex,
    fragmentShader:`varying vec3 pos;
uniform float clock;
void main(){
 vec3 v=normalize(cameraPosition-pos);
 float f=pow(1.-clamp(v.y,0.,1.),3.);
 float a=pos.x+.72*pos.z;
 float h=.5+.21*sin(pos.z*.8+clock+sin(.7*pos.x))+.13*sin(pos.z*2.7+clock*.84+sin(.4*a))+.16*sin(pos.z*6.2+sin(a)+clock*.76);
 h=mix(h,.42,smoothstep(.4,3.,fwidth(pos.z)));
 vec3 col=mix(vec3(.006,.058,.107),vec3(.054,.27,.325),h);
 col=mix(col,vec3(.67,.58,.63),f*.8);
 float spec=pow(max(dot(normalize(vec3(-.6,.63,.32)),reflect(-v,normalize(vec3(h*.32-.1,1.,h*.34-.18)))),0.),24.);
 col+=vec3(.98,.65,.39)*spec;
 gl_FragColor=vec4(col,1.);
 #include <colorspace_fragment>
}`
  }));
  ocean.rotation.x=-Math.PI/2;ocean.position.y=-6;
  e.ticks.push(clock=>t.value=clock);
}
const pearl=0xf1e4ca,sand=0xc4ae88,brass=0xdca45c,gold=0xffcb78,dark=0x182b42,roof=0x247578,
      cyan=0x84f6f1,stone=0x677983,base=0x354c60,white=0xe7f6ff;


// Create one connected tower shell per detail level. All instances of a given
// shape share one geometry. The entrance, terrace and spire elevations match.
function architecture(type,level,port){
  const palace=type==='spire',house=type==='house';
  const wall=port.id==='dawn'?0xd9e7ee:0xead5ac;
  const metal=port.id==='dawn'?0x7790ab:0xb58043;
  const glass=port.id==='dawn'?0x1c4769:0x164459;
  const top=palace?0xe7ac57:house?0x396977:0x397a7a;
  const points=[],tints=[],temp=new T.Color();
  function face(a,b,c,tint,k=1){
    points.push(...a,...b,...c);temp.setHex(tint).multiplyScalar(k);
    for(let i=0;i<3;i++)tints.push(temp.r,temp.g,temp.b);
  }
  function strip(lo,hi,r1,r2,n,paint,panes=false){
    const phase=Math.PI/n;
    const ring=(i,r,y)=>[sin(TAU*i/n+phase)*r,y,cos(TAU*i/n+phase)*r];
    for(let j=0;j<n;j++){
      const a=ring(j,r1,lo),b=ring(j+1,r1,lo),c=ring(j+1,r2,hi),d=ring(j,r2,hi);
      const col=panes&&j%2?wall:paint;
      if(r1)face(a,b,d,col);
      if(r2)face(b,c,d,col);
    }
  }
  const n=house?4:palace?[12,8,6][level]:[8,6,4][level];
  if(level===2){
    strip(0,.75,1,.81,n,house?wall:glass);
    strip(.75,.8,.81,.87,n,metal);
    strip(.8,1,.87,0,n,top);
  }else if(level===1){
    strip(0,.21,1,.96,n,base);
    strip(.21,.69,.96,.81,n,house?wall:glass,!house);
    strip(.69,.77,.81,.93,n,metal);
    strip(.77,.82,.93,.84,n,dark);
    strip(.82,1,.84,0,n,top);
  }else{
    strip(0,.12,1.04,.98,n,base);
    strip(.12,.25,.98,.91,n,wall);
    strip(.25,.29,.91,.97,n,metal);
    strip(.29,.58,.97,.87,n,glass,true);
    strip(.58,.606,.87,.89,n,metal);
    strip(.606,.726,.89,.82,n,glass);
    strip(.726,.765,.82,1.01,n,metal);
    strip(.765,.79,1.01,.92,n,dark);
    strip(.79,.806,.92,.96,n,gold);
    strip(.806,.839,.96,.89,n,top);
    strip(.839,.875,.89,.65,n,top);
    strip(.875,.93,.65,.21,n,top);
    strip(.93,1,.21,0,n,metal);
    if(palace){
      for(let j=0;j<n;j++){
        const a=TAU*j/n;
        const v=(radius,y,o)=>[radius*sin(a)+o*cos(a),y,radius*cos(a)-o*sin(a)];
        const A=v(1.07,.16,-.066),B=v(1.07,.16,.066),C=v(.93,.72,.04),D=v(.93,.72,-.04);
        face(A,B,D,wall);face(B,C,D,wall);
        for(let k=0;k<3;k++){
          const y=.626+k*.032;
          const L=v(.924,y,-.094),R=v(.924,y,.094),T1=v(.924,y+.015,.094),T2=v(.924,y+.015,-.094);
          face(L,R,T2,gold,1.22);face(R,T1,T2,gold,1.22);
        }
      }
    }
  }
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(points,3));
  g.setAttribute('color',new T.Float32BufferAttribute(tints,3));
  g.computeVertexNormals();
  return g;
}

function mountDistricts(e,layout){
  const plan=createDistrictLOD(layout,selectLodLevel),groups=new Map();
  const m=e.take(new T.MeshStandardMaterial({vertexColors:true,metalness:.18,roughness:.57,flatShading:true}));
  const tmp=new T.Object3D(),tint=new T.Color();
  const matrices=layout.buildings.map(b=>{
    tmp.position.set(b.x,b.y-b.depth,b.z);
    tmp.rotation.y=b.yaw;tmp.scale.set(b.r,b.h+b.depth,b.r);tmp.updateMatrix();
    return tmp.matrix.clone();
  });
  for(const type of ['spire','block','house']){
    const cap=layout.buildings.filter(b=>b.type===type).length;
    const packs=[0,1,2].map(level=>{
      const geo=e.take(architecture(type,level,e.port));
      const batch=e.take(new T.InstancedMesh(geo,m,cap));
      batch.instanceMatrix.setUsage(T.DynamicDrawUsage);
      batch.setColorAt(0,tint);batch.instanceColor.setUsage(T.DynamicDrawUsage);
      batch.frustumCulled=false;batch.count=0;batch.name=type+'-'+level;
      e.scene.add(batch);return batch;
    });
    groups.set(type,packs);
  }
  function rebuild(){
    for(const packs of groups.values())for(const pack of packs)pack.count=0;
    for(const b of layout.buildings){
      const level=plan.levels[b.id];if(level<0)continue;
      const pack=groups.get(b.type)[level],index=pack.count++;
      pack.setMatrixAt(index,matrices[b.id]);
      pack.setColorAt(index,tint.setRGB(b.shade,b.shade,b.shade));
    }
    for(const packs of groups.values())for(const pack of packs){
      pack.visible=pack.count>0;
      if(!pack.visible)continue;
      for(const attribute of [pack.instanceMatrix,pack.instanceColor]){
        attribute.clearUpdateRanges();attribute.addUpdateRange(0,pack.count*attribute.itemSize);
        attribute.needsUpdate=true;
      }
    }
  }
  return (planes,eye,scale)=>{
    const result=plan.update(b=>{
      const y=b.y+(b.h-b.depth)*.5;
      if(!sphereInFrustumPlanes(planes,b.x,y,b.z,b.bound))return null;
      const range=Math.hypot(b.x-eye.x,y-eye.y,b.z-eye.z);
      return range*scale/max(b.r,b.h*.16);
    },e.low);
    if(result.changed)rebuild();
    return result;
  };
}

const reliefShader=`
varying vec3 pos;
uniform vec3 grass;
uniform vec3 cliff;
uniform float survey;
uniform float fogScale;
void main(){
  vec3 v=normalize(cameraPosition-pos);
  vec3 n=normalize(cross(dFdx(pos),dFdy(pos)));
  float elev=pos.y+6.;
  float erosion=sin(.067*pos.x+.052*pos.z+sin(pos.z*.039))*.6+cos(.11*pos.z+.08*pos.x)*.4;
  float slope=1.-abs(n.y);
  float g=clamp(slope*2.8+smoothstep(98.,215.,elev)*.8+.085*erosion,0.,1.);
  vec3 field=mix(grass,cliff,g);
  field=mix(vec3(.53,.42,.249),field,smoothstep(1.,10.,elev));
  field=mix(field,vec3(.74,.82,.86),smoothstep(203.,296.,elev+erosion*18.)*smoothstep(.28,.93,n.y));
  float lit=.34+.71*max(0.,dot(n,normalize(vec3(-.62,.64,.36))));
  vec3 c=field*lit*(1.+.105*erosion);
  if(survey>.5){
    float contours=abs(fract(elev/20.+.5)-.5);
    float w=clamp(fwidth(elev/20.),.001,.3);
    c=mix(c,vec3(.35,.87,.74),.75*(1.-smoothstep(0.,w,contours)));
  }
  float haze=1.-exp(-pow(distance(pos,cameraPosition)*fogScale,2.));
  c=mix(c,vec3(.59,.53,.52),haze*.87);
  gl_FragColor=vec4(c,1.);
  #include <colorspace_fragment>
}`;
function mountRelief(e,patch,layout){
  const topo=createTileMeshPlan(patch,planTerrainLOD,layout);
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.BufferAttribute(patch.points,3));
  const buffer=new T.BufferAttribute(topo.indices,1).setUsage(T.DynamicDrawUsage);
  g.setIndex(buffer);g.setDrawRange(0,0);
  const palette={vesper:0x527b54,rill:0x458572,iris:0x837747,north:0x648b89,dawn:0x4e7d79,lyre:0x806354,haven:0x55783c};
  const uniforms={grass:{value:new T.Color(palette[e.port.id])},
    cliff:{value:new T.Color(0x8a7d73)},survey:{value:0},fogScale:{value:.001}};
  const mesh=e.mesh(g,new T.ShaderMaterial({uniforms,vertexShader:vertex,fragmentShader:reliefShader}));
  mesh.frustumCulled=false;mesh.name='Landscape';
  const buildings=mountDistricts(e,layout);
  const planes=new Float64Array(24),vp=new T.Matrix4(),before=new T.Matrix4(),forward=V();
  let lastHeight=0;
  const stats={wards:layout.wards.length,buildings:layout.buildings.length,seed:e.port.seed,levels:[0,0,0],
    visible:0,drawnTiles:0,triangles:0,reference:topo.indices.length/3,gridUpdates:0,cityUpdates:0};
  e.terrain={stats,contours(value){uniforms.survey.value=value?1:0;}};
  e.refine=(h)=>{
    const camera=e.camera,eye=camera.position;
    uniforms.fogScale.value=e.scene.fog.density*.88;
    vp.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse);
    if(vp.equals(before)&&h===lastHeight)return;
    lastHeight=h;before.copy(vp);camera.getWorldDirection(forward);
    extractFrustumPlanes(vp.elements,planes);
    const t=topo.update(tile=>{
      if(tile.hi<WATER_Y-.01||!sphereInFrustumPlanes(planes,tile.cx,tile.cy,tile.cz,tile.radius))return null;
      const depth=forward.x*(tile.cx-eye.x)+forward.y*(tile.cy-eye.y)+forward.z*(tile.cz-eye.z);
      return max(.01,depth-tile.radius);
    },min(16384,h),camera.fov*Math.PI/180,e.low?28:17);
    if(t.changed){
      buffer.clearUpdateRanges();buffer.addUpdateRange(0,t.count);buffer.needsUpdate=true;
      g.setDrawRange(0,t.count);
    }
    const b=buildings(planes,eye,clamp(885/h,.54,2.6));
    Object.assign(stats,{levels:b.counts,visible:b.visible,drawnTiles:t.tiles.length,
      triangles:t.triangles,gridUpdates:t.rewrites,cityUpdates:b.writes});
  };
}

async function city(e,ground){
  const patch=buildLandingPatch(e.port.seed);
  await step();alive(e.signal);
  const layout=planDistricts(patch);
  mountRelief(e,patch,layout);
  await step();alive(e.signal);
  const key=lights(e);
  const sky=createDarkEngineAtmosphere({THREE:T,scene:e.scene,tier:e.state.quality,
    preset:e.port.id==='dawn'?'clear':'sunset',radius:1930,seed:e.port.seed,light:key,coverage:.48});
  e.own(()=>sky.dispose());e.ticks.push((t,dt)=>sky.update(dt));
  e.scene.fog=new T.FogExp2(0xd8b9aa,ground?.00365:.00106);
  water(e);
  const {add,finish}=shapes(e),box=(...a)=>add('box',...a);
  const ring=(paint,x,y,z,r,h,lit=false)=>add('round',paint,x,y,z,r,h,r,0,lit);
  // An island court, layered rotundas and a ring of inhabited harbour wards.
  ring(base,0,-5,-112,110,10);ring(sand,0,.5,-112,109,2);
  ring(dark,0,5,-112,87,8);ring(brass,0,9,-112,88,1.6);
  ring(pearl,0,14,-112,72,9);ring(roof,0,19,-112,74,3);
  ring(brass,0,21,-112,73,1);
  for(const {x,z,radius:r,angle:a} of layout.wards){
    ring(base,x,-4.5,z,r,10);ring(brass,x,.43,z,r,.87);ring(stone,x,1,z,r-.3,.8);
    box(stone,158*sin(a),.21,-112+158*cos(a),10,2,125,a);
    box(gold,158*sin(a),1.23,-112+158*cos(a),.62,.16,125,a,true);
  }
  // Ground coordinates are metres. The central avenue is shared by both levels.
  box(base,0,-4,57,27,7.9,190);
  box(stone,0,-.18,57,21,.36,190);
  for(let i=-6;i<26;i++){
    const z=i*6;
    box(base,0,.006,z,20,.012,.064);
    for(const s of [-1,1]){
      box(dark,10.5*s,.68,z,1,1.32,6);
      box(brass,s*10.5,1.36,z,1.1,.14,6);
      box(gold,s*6.15,.02,z,.11,.028,5.83,0,true);
      box(sand,s*5.8,.024,z,.15,.025,5.86);
      box(base,s*3.4,.016,z,.06,.022,5.94);
      if(i%3!==0)continue;
      ring(brass,s*10.5,1.46,z,1.12,1);
      add('facet',pearl,s*10.5,4,z,.61,5,.61);
      add('spire',gold,s*10.5,7.48,z,.49,2,.49,0,true);
      box(dark,s*10.5,6.66,z,.9,.4,.9);
      box(roof,s*9.04,4.86,z,1.96,3.66,.09);
      box(brass,s*9.04,6.68,z,3,.12,.12);
      box(gold,s*9.04,4.86,z+.075,.84,.84,.06,0,true,0,Math.PI/4);
    }
  }
  finish();
  if(!ground){
    e.marks.push({point:V(0,5,54+e.state.position[2]),label:'왕도 대로',next:'ground',hot:true});
    return ([yaw,pitch,zoom],aspect)=>{
      const target=V(0,73,-81),eye=e.camera.position;
      const distance=max(547,303/aspect)*zoom*(1+max(0,zoom-1.35)*.74);
      e.orbit(target,distance,.63+yaw,clamp(.268+pitch,.12,1.45),1,6500);
      // Pull the eye above nearby peaks on a shallow pass over the coast.
      if(Math.abs(eye.x)<1590&&Math.abs(eye.z+112)<1590){
        eye.y=max(eye.y,patch.ground(eye.x,eye.z)+75);
        e.camera.lookAt(target);
      }
      e.scene.fog.density=.00106*min(1,540/distance);
    };
  }
}

function hangar(e){
  lights(e,true);
  const {add,finish}=shapes(e);
  const box=(...a)=>add('box',...a);
  e.scene.background=new T.Color(0x101c32);
  e.scene.fog=new T.FogExp2(0x162d48,.016);
  add('round',dark,0,-.58,0,37,1,37);
  add('round',base,0,-.31,0,8,.6,8);
  add('round',stone,0,-.11,0,7.4,.22,7.4);
  for(const [r,w,c] of [[4,.04,gold],[4.18,.1,dark],[6.64,.24,dark],[6.94,.05,cyan],[7.62,.16,brass]]){
    const ring=e.mesh(new T.RingGeometry(r,r+w,96),new T.MeshBasicMaterial({color:c}));
    ring.rotation.x=-Math.PI/2;ring.position.y=.01;
  }
  for(let i=0;i<24;i++){
    const a=i*TAU/24,x=sin(a),z=cos(a);
    box(dark,21*x,8,21*z,6.1,28,1,a);
    box(i%2===0?base:stone,19*x,8,19*z,4.48,21,1.26,a);
    box(dark,18.1*x,6,18.1*z,3.57,14,.77,a);
    box(i%3===0?gold:cyan,17.59*x,9,17.59*z,.22,6.88,.22,a,true);
    box(brass,17.4*x,4,17.4*z,.27,1.23,.24,a);
    for(let j=0;j<5;j++)box(base,17.3*x,j*3,17.3*z,4.71,.18,.52,a);
    box(white,6.2*x,.017,6.2*z,.083,.017,.47,a,true);
    if(i%3===0){
      box(base,14*x,8,14*z,1.5,20,1.61,a);
      box(gold,13.1*x,8,13.1*z,.29,12,.18,a,true);
      box(dark,9*x,14,9*z,1.62,.65,11,a);
      box(white,9*x,13.61,9*z,.74,.14,6,a,true);
    }
  }
  finish();
  for(const [r,d,c] of [[6.61,.24,base],[6.28,.046,cyan],[5.92,.023,white]]){
    const ring=e.mesh(new T.TorusGeometry(r,d,7,96),new T.MeshBasicMaterial({color:c}));
    ring.position.set(0,5.23,-7.92);
  }
}

function machine(e,inside){
  const model=createWalkerRig({THREE:T,scene:e.scene});
  e.own(()=>model.dispose());
  const drive=createWalker({rig:e.sky.rigs.find(r=>r.id==='gold')??null});
  e.drive=drive;
  e.own(()=>drive.dispose());
  const tx=glowTexture(e);
  const shade=e.mesh(new T.PlaneGeometry(13.7,9.4),new T.MeshBasicMaterial({
    map:tx,color:0x01050c,transparent:true,depthWrite:false,opacity:.87}));
  shade.rotation.x=-Math.PI/2;
  const start=e.state.position[2];
  e.ticks.push((t,dt)=>{
    if(!inside&&e.position[2]>42&&drive.status.mode==='walking')drive.command('stand');
    const p=drive.update(dt);
    model.apply(p);
    const z=inside?0:54+start+p.z;
    if(!inside)e.position[2]=start+p.z;
    model.root.position.z=z;shade.position.set(p.x,.052,z);
  });
  return ([yaw,pitch,zoom],aspect)=>{
    const target=V(0,5.1,inside?0:54+e.position[2]);
    const d=max(11,max(20.8,14/aspect)*zoom);
    e.orbit(target,d,(inside?.47:.28)+yaw,clamp((inside?.1:-.024)+pitch,-Math.min(.095,4.5/d),.99),inside?max(.1,d-6.6):.2,inside?125:4500);
  };
}

export async function buildScene(request,world){
  const {own,signal,state}=request;
  await step();alive(signal);
  const port=ports.find(p=>p.id===state.site);
  const scene=new T.Scene(),camera=new T.PerspectiveCamera(39,1,.1,100);
  const take=resource=>{own(()=>resource.dispose());return resource;};
  const e={...request,world,port,scene,camera,take,position:[...state.position],ticks:[],marks:[],low:state.quality==='mobile',
    mesh(g,m){
      const obj=new T.Mesh(take(g),take(m));scene.add(obj);return obj;
    },
    orbit(target,r,yaw,pitch,near,far){
      camera.near=near;camera.far=far;
      camera.position.set(r*sin(yaw)*cos(pitch),r*sin(pitch),r*cos(yaw)*cos(pitch)).add(target);
      camera.lookAt(target);
    }
  };
  own(()=>scene.clear());
  let pose;
  switch(state.layer){
    case 'cluster':pose=cluster(e);break;
    case 'planet':pose=await planet(e);break;
    case 'city':pose=await city(e,false);break;
    case 'ground':await city(e,true);pose=machine(e,false);break;
    case 'hangar':hangar(e);pose=machine(e,true);break;
    default:throw Error('Unmapped layer');
  }
  alive(signal);
  let elapsed=0;
  function draw(w,h,view,dt){
    elapsed+=dt;
    for(const tick of e.ticks)tick(elapsed,dt);
    const aspect=w/h;
    e.cropSky?.(aspect);
    pose(view,aspect);
    const small=w<720;
    const dx=small||state.layer==='cluster'?0:state.layer==='planet'?.096:.049;
    const dy=small?-.026:0;
    camera.setViewOffset(w,h,-dx*w,dy*h,w,h);
    camera.updateProjectionMatrix();camera.updateMatrixWorld();
    e.refine?.(h);
  }
  draw(1000,740,state.cameras[state.layer],0);
  return {scene,camera,draw,marks:e.marks,position:e.position,port,sky:e.sky,drive:e.drive,terrain:e.terrain};
}
