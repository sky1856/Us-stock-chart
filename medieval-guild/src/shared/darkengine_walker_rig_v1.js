/** Original procedural heavy biped. Three.js r169 is owned by the caller. */
import { WALKER as C } from './darkengine_walker_v1.js';

const gold=0xe1a34d, edge=0xffd88b, brass=0x9b632c, white=0xe8e1ce;
const ink=0x17212c, iron=0x354454, black=0x0b111b, silver=0x8498a6, neon=0x5ff8f1;
const pi=Math.PI, axis=[0,0,pi/2], front=[pi/2,0,0];

// Upper-body channels in radians. Each row specifies the neutral pose, stride
// gain, load-transfer gain, mechanical stops and optional bilateral mirroring.
const channel=(bias,stride,weight,min,max,mirror=false)=>
  Object.freeze({bias,stride,weight,min,max,mirror});
export const WALKER_JOINTS=Object.freeze({
  pelvisPitch:channel(.018,0,0,-.05,.09),
  pelvisYaw:channel(0,.128,0,-.09,.09),
  chestPitch:channel(.055,0,0,-.06,.12),
  chestYaw:channel(0,-.41,0,-.23,.23),
  chestRoll:channel(0,0,-.079,-.105,.105),
  headPitch:channel(-.045,0,0,-.21,.18),
  headYaw:channel(0,.274,0,-.39,.39),
  headRoll:channel(0,0,.065,-.13,.13),
  shoulderPitch:channel(.095,-.69,0,-.42,.53),
  shoulderRoll:channel(.143,0,0,.115,.3,true),
  elbowPitch:channel(-.36,-.146,0,-.86,-.16),
  elbowRoll:channel(-.071,0,0,-.105,.01,true)
});

function motionProfile(overrides){
  if(!overrides||typeof overrides!=='object'||Array.isArray(overrides))throw TypeError('joint profile');
  const profile={...WALKER_JOINTS};
  for(const [name,edits] of Object.entries(overrides)){
    if(!Object.hasOwn(profile,name)||!edits||typeof edits!=='object'||Array.isArray(edits))
      throw TypeError('unknown joint '+name);
    const stop=WALKER_JOINTS[name];
    for(const [key,value] of Object.entries(edits)){
      if(!['min','max','bias','stride','weight'].includes(key)||!Number.isFinite(value)||Math.abs(value)>4)
        throw TypeError('invalid joint field '+name+'.'+key);
    }
    const c={...stop,...edits};
    if(c.min<stop.min||c.max>stop.max||c.bias<c.min||c.bias>c.max)
      throw RangeError('joint travel '+name);
    profile[name]=Object.freeze(c);
  }
  return Object.freeze(profile);
}
function angle(c,pose,side=1){
  const a=c.bias+(c.stride*pose.stride+c.weight*pose.weight)*(c.mirror?1:side);
  return Math.max(c.min,Math.min(c.max,a))*(c.mirror?side:1);
}

export function createWalkerRig({THREE:T,scene,motion={}}={}) {
  const profile=motionProfile(motion);
  if(!T?.BufferGeometry||!scene?.isScene)throw new TypeError('Three scene required');
  const root=new T.Group();root.name='DarkEngine.Walker';
  const batches=new Map(), shells=[], links=[], resources=new Set(), highlights=[];
  const steel=new T.MeshStandardMaterial({vertexColors:true,metalness:.64,roughness:.31,flatShading:true});
  const finish=new T.MeshStandardMaterial({vertexColors:true,metalness:.69,roughness:.29,flatShading:true});
  const light=new T.MeshBasicMaterial({vertexColors:true,toneMapped:false});
  const overlay=new T.MeshBasicMaterial({color:neon,depthTest:false,depthWrite:false,transparent:true,opacity:.85});
  const trace=new T.LineBasicMaterial({color:0x97fefa,depthTest:false,depthWrite:false,transparent:true,opacity:.84});
  for(const m of [steel,finish,light,overlay,trace])resources.add(m);
  const tmp=new T.Object3D(), shade=new T.Color();
  function anchor(parent,name,pos=[0,0,0],shell=false) {
    const g=new T.Group();g.name=name;g.position.fromArray(pos);
    parent.add(g); if(shell)shells.push(g);
    g.userData.shell=shell;return g;
  }
  // Bake all details on a rigid carrier into one draw per material.
  function bake(g,geo,color,pos=[0,0,0],rot=[0,0,0]){
    tmp.position.fromArray(pos);tmp.rotation.set(...rot);tmp.updateMatrix();
    geo.applyMatrix4(tmp.matrix);
    const mat=color===neon?light:g.userData.shell?finish:steel;
    if(!batches.has(g))batches.set(g,new Map());
    const sets=batches.get(g);
    if(!sets.has(mat))sets.set(mat,{positions:[],colors:[]});
    const data=sets.get(mat),p=geo.attributes.position,idx=geo.index;
    shade.setHex(color);
    for(let i=0;i<(idx?idx.count:p.count);i++){
      const k=idx?idx.getX(i):i;
      data.positions.push(p.getX(k),p.getY(k),p.getZ(k));
      data.colors.push(shade.r,shade.g,shade.b);
    }
    geo.dispose();
  }
  function box(g,col,x,y,z,w,h,d,r){bake(g,new T.BoxGeometry(w,h,d),col,[x,y,z],r);}
  function tube(g,col,x,y,z,r,h,rot,n=12){bake(g,new T.CylinderGeometry(r,r,h,n),col,[x,y,z],rot);}
  function ring(g,col,x,y,z,r,thick,rot){bake(g,new T.TorusGeometry(r,thick,6,24),col,[x,y,z],rot);}
  // Each cross section is [height, half-width, half-depth, fore/aft, lateral].
  function cast(g,col,rows,bevel=.29){
    const pts=[],indices=[];
    rows.forEach(([y,w,d,z=0,x=0],k)=>{
      const b=1-bevel;
      for(const [u,v] of [[-b,1],[b,1],[1,b],[1,-b],[b,-1],[-b,-1],[-1,-b],[-1,b]])
        pts.push(x+w*u,y,z+d*v);
      if(k)for(let j=0;j<8;j++){
        const a=8*(k-1)+j,c=8*(k-1)+(j+1)%8;
        indices.push(a,c,a+8,c,c+8,a+8);
      }
    });
    const top=8*(rows.length-1);
    for(let i=1;i<7;i++)indices.push(0,i+1,i,top,top+i,top+i+1);
    const geo=new T.BufferGeometry();
    geo.setAttribute('position',new T.Float32BufferAttribute(pts,3));geo.setIndex(indices);
    bake(g,geo,col);
  }
  function bearing(g,y,r,w){
    tube(g,black,0,y,0,r,w,axis,16);
    for(const side of [-1,1]){
      tube(g,silver,side*(w*.5+.012),y,0,r*.81,.06,axis);
      tube(g,ink,side*(w*.5+.055),y,0,r*.64,.04,axis);
      tube(g,brass,side*(w*.5+.084),y,0,r*.39,.028,axis,8);
      tube(g,neon,side*(w*.5+.10),y,0,r*.13,.02,axis);
    }
  }
  const pelvis=anchor(root,'Pelvis'), torso=anchor(pelvis,'Chest',[0,.46,0]);
  const head=anchor(torso,'Helmet',[0,3.09,.14]);
  const arms=[];
  cast(pelvis,iron,[[-.34,.68,.44],[.05,1,.65],[.51,.72,.5]]);
  tube(torso,black,0,.56,0,.68,1.32);
  for(let i=0;i<5;i++) {
    const y=.09+i*.22;
    cast(torso,i%2?iron:ink,[[y,.72,.62],[y+.13,.86,.68],[y+.19,.78,.64]]);
    box(torso,brass,0,y+.11,.684,.59,.037,.043);
  }
  const belt=anchor(pelvis,'Waist armor',[0,0,0],true);
  cast(belt,gold,[[-.39,.39,.38,.41],[.12,.92,.48,.39],[.4,.78,.49,.34]]);
  box(belt,ink,0,.16,.89,.58,.24,.08);
  box(belt,edge,0,.16,.94,.15,.15,.04,[0,0,.785]);
  cast(torso,ink,[[1,.81,.7],[1.72,1.32,.87],[2.64,1.52,.76],[2.97,.65,.54]]);
  const chest=anchor(torso,'Breastplate',[0,0,0],true);
  cast(chest,gold,[[1.06,.36,.39,.4],[1.76,1.07,.65,.35],[2.4,1.52,.67,.35],[2.82,1.38,.47,.29],[3,.74,.3,.17]]);
  cast(chest,brass,[[1.05,.19,.10,.85],[1.8,.33,.12,.99],[2.48,.38,.13,.99],[2.79,.19,.08,.83]]);
  cast(chest,edge,[[1.08,.036,.05,.96],[2.05,.12,.08,1.13],[2.55,.1,.12,1.04]]);
  tube(chest,black,0,2.27,1.14,.435,.2,front,8);
  ring(chest,edge,0,2.27,1.25,.36,.055);
  tube(chest,iron,0,2.27,1.26,.285,.08,front);
  ring(chest,neon,0,2.27,1.32,.22,.024);
  box(chest,neon,0,2.27,1.33,.20,.20,.03,[0,0,.785]);
  tube(torso,silver,0,3,0,.39,.67);
  cast(head,ink,[[-.03,.29,.36,.08],[.38,.51,.54],[.86,.5,.49,-.05],[1.09,.28,.32,-.08]]);
  const helm=anchor(head,'Crown',[0,0,0],true);
  cast(helm,white,[[.64,.55,.61,-.018],[.86,.55,.54,-.06],[1.13,.37,.43,-.17],[1.23,.19,.26,-.25]]);
  cast(helm,gold,[[.58,.055,.22,.54],[.9,.108,.57,.09],[1.25,.1,.36,-.19],[1.51,.04,.15,-.41]]);
  cast(helm,white,[[-.09,.13,.17,.35],[.29,.34,.22,.42],[.47,.24,.16,.46]]);
  box(head,neon,0,.552,.559,.76,.067,.047);
  for(const s of [-1,1]){
    tube(head,brass,s*.511,.58,-.03,.276,.135,axis);
    tube(head,ink,s*.586,.58,-.03,.19,.04,axis);
    cast(helm,gold,[[.12,.11,.18,.095,s*.43],[.74,.112,.33,.0,s*.495],[1.18,.09,.19,-.16,s*.61],[1.66,.02,.034,-.46,s*.73]]);
    box(head,neon,s*.29,.586,.548,.24,.075,.055,[0,0,s*.25]);
    for(let j=0;j<3;j++)box(helm,ink,s*(.086+.061*j),.25,.646,.026,.19-.026*j,.034);
    const tilt=[0,-s*.13,s*.37];
    box(chest,ink,s*.93,2.48,.94,.89,.285,.165,tilt);
    box(chest,edge,s*.94,2.64,.95,.98,.075,.185,tilt);
    for(let k=0;k<5;k++)box(chest,silver,s*(.637+k*.14),2.38+.055*k,1.045,.055,.20,.04,[0,0,s*.13]);
    box(chest,white,s*.85,1.9,.931,.76,.18,.142,[0,0,s*.49]);
    // Rear heat exchangers with canted fins.
    cast(torso,iron,[[.78,.28,.35,-.85,s*.83],[2.65,.42,.46,-.94,s*.96],[3.33,.31,.31,-.83,s*.98]]);
    tube(torso,ink,s*.84,.95,-.96,.276,.58);
    cast(chest,brass,[[2.57,.14,.34,-.98,s*.99],[3.79,.142,.31,-1.1,s*1.15],[4.56,.03,.05,-1.45,s*1.34]]);
    for(let j=0;j<4;j++)box(torso,silver,s*.97,1.76+j*.21,-1.414,.46,.045,.06);
    // A shoulder gimbal carries the separate vambrace and articulated hand.
    const arm=anchor(torso,'Arm '+s,[1.89*s,2.43,0]);
    const fore=anchor(arm,'Elbow '+s,[0,-1.79,0]);
    arms.push({arm,fore,s});
    bearing(arm,0,.53,1.06);
    tube(arm,iron,0,-.92,0,.36,1.51);
    for(let j=0;j<3;j++)tube(arm,silver,0,-.74-j*.29,0,.392,.087);
    const shoulder=anchor(arm,'Pauldron '+s,[0,0,0],true);
    cast(shoulder,gold,[[-.58,.73,.73,0,s*.15],[.32,.96,.95,0,s*.18],[.78,.68,.81,-.05,s*.16],[.91,.39,.67,-.13,s*.12]]);
    cast(shoulder,edge,[[-.57,.75,.75,0,s*.15],[-.455,.819,.827,0,s*.15]]);
    cast(shoulder,white,[[-.35,.49,.09,.763,s*.13],[.23,.58,.14,.857,s*.15],[.58,.35,.075,.832,s*.14]]);
    box(shoulder,brass,.14*s,.123,1.012,.247,.247,.042,[0,0,.785]);
    box(shoulder,black,.14*s,.123,1.041,.116,.116,.026,[0,0,.785]);
    cast(shoulder,brass,[[-.41,.18,.58,-.08,.86*s],[.36,.22,.64,-.17,1.01*s],[1.30,.029,.26,-.39,1.46*s]]);
    for(let j=0;j<2;j++)cast(shoulder,j?iron:ink,[[-1.17+j*.26,.58,.51,0,.15*s],[-.94+j*.26,.68,.64,0,.14*s],[-.72+j*.26,.53,.56,0,.11*s]]);
    bearing(fore,0,.39,.82);
    tube(fore,iron,0,-1.03,0,.34,1.68);
    const gauntlet=anchor(fore,'Vambrace '+s,[0,0,0],true);
    cast(gauntlet,gold,[[-1.62,.36,.38,0],[-.70,.53,.58,.08,s*.05],[-.29,.46,.49,.05,s*.04]]);
    cast(gauntlet,white,[[-1.54,.17,.08,.37],[-.78,.29,.105,.59],[-.47,.27,.06,.56]]);
    for(let j=0;j<3;j++)box(gauntlet,black,.49*s,-.82-j*.16,-.01,.079,.064,.42);
    tube(fore,brass,0,-1.63,0,.392,.135);
    cast(fore,ink,[[-2.28,.25,.27,.07],[-2.06,.324,.34,.07],[-1.80,.24,.22,.04]]);
    for(let j=0;j<4;j++)box(fore,iron,.12*s,-2.286,-.19+j*.173,.39,.34,.151,[0,0,-s*.08]);
    box(fore,silver,-.16*s,-2.07,.351,.24,.39,.21,[.42,0,0]);
  }

  for(const s of [-1,1]){
    const upper=anchor(root,'Hip '+s),lower=anchor(root,'Knee '+s),sole=anchor(root,'Foot '+s);
    const thigh=anchor(upper,'Thigh shell '+s,[0,-.3,0],true);
    const shin=anchor(lower,'Shin shell '+s,[0,0,0],true);
    const cap=anchor(lower,'Knee shield '+s,[0,0,0],true);
    const boot=anchor(sole,'Sabatons '+s,[0,0,0],true);
    links.push({upper,lower,sole,thigh,shin,cap,boot});
    bearing(upper,0,.399,.89);
    for(const [g,length] of [[upper,C.thigh],[lower,C.shin]]){
      tube(g,black,0,-length/2,0,.247,length-.32);
      for(const q of [-1,1]){
        tube(g,iron,q*.247,-length*.59,-.186,.113,length*.68);
        tube(g,silver,q*.247,-length*.29,-.186,.079,length*.34);
      }
    }
    bearing(lower,0,.37,.93);
    cast(cap,gold,[[-.58,.22,.15,.369],[-.02,.48,.18,.482],[.35,.35,.125,.427]]);
    box(cap,ink,0,-.008,.68,.389,.131,.03);
    box(cap,neon,0,-.008,.701,.243,.049,.025);
    // Local rail coordinates run 0..-1. All main plates stay inside z >= -plateBack.
    cast(thigh,iron,[[-1,.39,.39],[-.76,.529,.51],[-.25,.571,.52],[0,.448,.426]]);
    cast(thigh,white,[[-.935,.29,.099,.366],[-.7,.444,.136,.486],[-.185,.493,.138,.492],[0,.361,.12,.384]]);
    cast(thigh,gold,[[-.58,.085,.265,0,.517*s],[-.15,.129,.408,0,.556*s],[0,.108,.34,0,.482*s]]);
    cast(thigh,brass,[[-.985,.407,.424],[-.932,.437,.453]]);
    cast(shin,gold,[[-1,.369,.38],[-.76,.52,.491,.01],[-.38,.58,.54,.02],[-.13,.54,.527],[0,.438,.411]]);
    cast(shin,white,[[-1,.19,.103,.38],[-.38,.401,.147,.531],[-.09,.316,.152,.476],[0,.183,.09,.417]]);
    cast(shin,edge,[[-.917,.044,.07,.459],[-.377,.077,.055,.697],[-.11,.052,.071,.62]]);
    for(let k=0;k<3;k++)box(shin,ink,.561*s,-.38-k*.081,.018,.065,.036,.49);
    bearing(sole,C.ankle,.323,.852);
    cast(sole,black,[[0,.45,.717,.14],[.144,.52,.717,.14],[.247,.49,.665,.14]]);
    cast(boot,iron,[[.172,.501,.699,.14],[.29,.518,.693,.14],[.467,.461,.51,.07],[.61,.37,.31,-.05]]);
    cast(boot,gold,[[.213,.507,.251,.607],[.352,.497,.249,.602],[.545,.35,.17,.431]]);
    box(boot,edge,0,.243,.856,.612,.064,.016);
  }
  const meshes=[];
  for(const [anchor,sets] of batches)for(const [mat,data] of sets){
    const g=new T.BufferGeometry();
    g.setAttribute('position',new T.Float32BufferAttribute(data.positions,3));
    g.setAttribute('color',new T.Float32BufferAttribute(data.colors,3));
    g.computeVertexNormals();g.computeBoundingSphere();resources.add(g);
    const mesh=new T.Mesh(g,mat);
    mesh.castShadow=mat!==light;mesh.receiveShadow=mat!==light;
    anchor.add(mesh);meshes.push(mesh);
  }
  batches.clear();
  const pointsGeo=new T.SphereGeometry(.142,10,7);
  const pathGeo=new T.BufferGeometry();
  const path=new T.BufferAttribute(new Float32Array(24),3);
  pathGeo.setAttribute('position',path);resources.add(pathGeo);resources.add(pointsGeo);
  const diagnostics=anchor(root,'Joint paths');diagnostics.visible=false;
  const lines=new T.LineSegments(pathGeo,trace);
  lines.frustumCulled=false;lines.renderOrder=10;diagnostics.add(lines);
  for(let i=0;i<6;i++){
    const p=new T.Mesh(pointsGeo,overlay);p.renderOrder=11;diagnostics.add(p);highlights.push(p);
  }
  scene.add(root);
  let disposed=false;
  // All world coordinates are rebased at the current ground translation. The
  // mechanical pose never depends on camera position or display frame rate.
  function apply(p,groundY=0){
    if(disposed)return false;
    const {x,y,z,legs}=p, j=profile;
    pelvis.position.set(x,y-groundY,0);
    pelvis.rotation.set(angle(j.pelvisPitch,p),angle(j.pelvisYaw,p),0);
    torso.rotation.set(angle(j.chestPitch,p),angle(j.chestYaw,p),angle(j.chestRoll,p));
    head.rotation.set(angle(j.headPitch,p),angle(j.headYaw,p),angle(j.headRoll,p));
    for(const {s,arm,fore} of arms){
      arm.rotation.set(angle(j.shoulderPitch,p,s),0,angle(j.shoulderRoll,p,s));
      fore.rotation.set(angle(j.elbowPitch,p,s),0,angle(j.elbowRoll,p,s));
    }
    for(let i=0;i<2;i++){
      const a=legs[i],{upper,lower,sole,thigh,shin,cap}=links[i],m=a.armor.trim;
      upper.position.set(a.hip[0],a.hip[1]-groundY,a.hip[2]-z);
      lower.position.set(a.knee[0],a.knee[1]-groundY,a.knee[2]-z);
      upper.rotation.set(-a.upper,0,a.roll,'ZXY');
      lower.rotation.set(-a.lower,0,a.roll,'ZXY');
      cap.rotation.x=-a.bend*.5;
      thigh.scale.y=C.thigh-.30-m;
      shin.position.y=-m;shin.scale.y=C.shin-.46-m;
      sole.position.set(a.foot.x,a.foot.y-groundY,a.foot.z-z);
      sole.rotation.x=-a.foot.pitch;
      const vertices=[a.hip,a.knee,a.ankle];
      for(let k=0;k<3;k++){
        const v=vertices[k];
        highlights[i*3+k].position.set(v[0],v[1]-groundY,v[2]-z);
      }
      for(let k=0;k<4;k++){
        const v=vertices[[0,1,1,2][k]];
        path.setXYZ(4*i+k,v[0],v[1]-groundY,v[2]-z);
      }
    }
    path.needsUpdate=true;
    return true;
  }
  function inspect(enabled){
    if(disposed)return false;
    diagnostics.visible=!!enabled;
    for(const g of shells)g.visible=!enabled;
    return true;
  }
  function dispose(){
    if(disposed)return false;
    root.removeFromParent();
    for(const item of resources)item.dispose();
    resources.clear();disposed=true;return true;
  }
  return Object.freeze({root,apply,inspect,dispose,profile,links:Object.freeze(links),
    stats:Object.freeze({batches:meshes.length,triangles:meshes.reduce((n,m)=>n+m.geometry.attributes.position.count/3,0)})});
}
