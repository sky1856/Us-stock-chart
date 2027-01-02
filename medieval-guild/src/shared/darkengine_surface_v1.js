/**
 * Local landing patch in metres. +Y up, +X east, +Z south. CPU-only.
 * Inject the edge planner (#563) and building selector (#237) at the host.
 */
export const MODULE_VERSION='1.0.0';
export const WATER_Y=-6;
const {sin,cos,hypot,min,max,abs,floor}=Math;
const mix=(a,b,t)=>a+(b-a)*t;
function smooth(a,b,v){const t=max(0,min(1,(v-a)/(b-a)));return t*t*(3-2*t);}
function check(ok,label){if(!ok)throw RangeError('Surface: '+label);}
const validSeed=seed=>Number.isSafeInteger(seed)&&seed>=0&&seed<=4294967295;
function random(seed){return ()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296);}

// Shared seed and local tangent axes; neither time nor graphics settings are inputs.
export function createRelief(seed){
  check(validSeed(seed),'seed');
  const rng=random(seed);
  const grid=Float32Array.from({length:65536},rng);
  function sample(x,z,size){
    x=x/size+37.123;z=z/size+11.675;
    const i=floor(x),j=floor(z);
    x-=i;z-=j;x*=x*(3-2*x);z*=z*(3-2*z);
    const a=i&255,b=(i+1)&255,r=(j&255)<<8,s=((j+1)&255)<<8;
    return mix(mix(grid[r+a],grid[r+b],x),mix(grid[s+a],grid[s+b],x),z);
  }
  const angle=rng()*Math.PI*2,dx=cos(angle),dz=sin(angle);
  const range=160+rng()*155;
  function heightAt(x,z){
    check(Number.isFinite(x)&&Number.isFinite(z)&&abs(x)<=1e6&&abs(z)<=1e6,'position');
    z+=112;
    const d=hypot(x,z);
    // Keep the court, bridge footings and all 14 quays in the same harbour.
    if(d<=294)return WATER_Y-15;
    const warp=sample(x,z,224)-.5,n=sample(x,z,90)-.5;
    const reach=d+warp*156+n*42;
    const land=smooth(278,412,reach)*smooth(294,355,d);
    const channel=(x*dx+z*dz)/d;
    const inlet=smooth(.78,.975,channel)*(1-smooth(660,928,d));
    const fold=(1-abs(sample(x+warp*144,z+82*n,248)*2-1));
    const slope=range*smooth(548,1100,d);
    const noise=(sample(x,z,43)-.5)*.14+(sample(x,z,21)-.5)*.067;
    const rock=slope*(.225+.23*warp+.64*fold*fold+.19*n+noise*.48);
    const surface=9+18*warp+10*n+noise*33+rock;
    return mix(WATER_Y-15,surface,land*(1-.98*inlet));
  }
  return Object.freeze({heightAt,seed});
}

// Every tile addresses the same finest lattice. A coarse boundary has no
// odd sample; collapse the adjacent finer edge index before emitting triangles.
// Use the inward diagonal at the southeast corner when both sides contract.
export function stitchGrid(segments,edges=[]){
  check(Number.isInteger(segments)&&segments>=2&&segments<=128&&!(segments&(segments-1)),'segments');
  check(Array.isArray(edges)&&edges.every(k=>['north','east','south','west'].includes(k)),'edges');
  const n=segments,north=edges.includes('north'),east=edges.includes('east'),
    south=edges.includes('south'),west=edges.includes('west');
  function id(x,z){
    if((x&1)&&((!z&&north)||(z===n&&south)))x--;
    if((z&1)&&((!x&&west)||(x===n&&east)))z--;
    return z*(n+1)+x;
  }
  const ids=[];
  function tri(a,b,c){if(a!==b&&b!==c&&a!==c)ids.push(a,b,c);}
  for(let z=0;z<n;z++)for(let x=0;x<n;x++){
    const a=id(x,z),b=id(x+1,z),c=id(x,z+1),d=id(x+1,z+1);
    if(east&&south&&x===n-1&&z===n-1){tri(a,c,d);tri(a,d,b);}
    else {tri(a,c,b);tri(b,c,d);}
  }
  return Uint16Array.from(ids);
}
const tileSize=320,tilesAcross=10,segments=16;
const side=tilesAcross*segments,spacing=tileSize/segments,width=side+1;
const extent=tileSize*tilesAcross,offset=extent/2;
export function buildLandingPatch(seed){
  const relief=createRelief(seed);
  const points=new Float32Array(3*width*width);
  const at=(i,j)=>points[3*(j*width+i)+1];
  for(let j=0;j<width;j++)for(let i=0;i<width;i++){
    const x=i*spacing-offset,z=j*spacing-offset-112,o=(i+j*width)*3;
    points[o]=x;points[o+1]=relief.heightAt(x,z);points[o+2]=z;
  }
  // Piecewise linear interpolation on the same NE/SW diagonal as stitchGrid.
  function coarse(i,j,s){
    const x=min(side-s,floor(i/s)*s),z=min(side-s,floor(j/s)*s);
    const a=(i-x)/s,b=(j-z)/s;
    return a+b<=1?at(x,z)*(1-a-b)+at(x+s,z)*a+at(x,z+s)*b:
      at(x+s,z+s)*(a+b-1)+at(x+s,z)*(1-b)+at(x,z+s)*(1-a);
  }
  function ground(x,z){
    check(Number.isFinite(x)&&Number.isFinite(z)&&abs(x)<=offset&&abs(z+112)<=offset,'outside patch');
    return coarse((x+offset)/spacing,(z+112+offset)/spacing,1);
  }
  const tiles=[];
  for(let y=0;y<tilesAcross;y++)for(let x=0;x<tilesAcross;x++){
    let lo=Infinity,hi=-Infinity;
    const errors=[0,0,0,0];
    for(let j=y*segments;j<=(y+1)*segments;j++)for(let i=x*segments;i<=(x+1)*segments;i++){
      const v=at(i,j);lo=min(v,lo);hi=max(v,hi);
      for(let k=1;k<errors.length;k++)errors[k]=max(errors[k],abs(coarse(i,j,1<<k)-v));
    }
    for(let k=2;k<errors.length;k++)errors[k]=max(errors[k],errors[k-1]);
    const radius=hypot(tileSize*.5,tileSize*.5,(hi-lo)*.5);
    tiles.push(Object.freeze({x,y,cx:(x+.5)*tileSize-offset,cy:(hi+lo)/2,
      cz:(y+.5)*tileSize-offset-112,radius,lo,hi,errors:Object.freeze(errors)}));
  }
  return Object.freeze({points,tiles:Object.freeze(tiles),width,extent,spacing,segments,ground,seed});
}

// A fixed foundation must not separate from its terrain when the camera moves.
// Keep one extra fine cell around each lot: a stitch can retriangulate the
// outermost row of a fine tile, including the corner beside a coarser pair.
function foundationTiles(patch,layout){
  const fixed=new Set();
  if(!layout)return fixed;
  const across=(patch.width-1)/patch.segments;
  const size=patch.segments*patch.spacing;
  const column=(x,origin)=>max(0,min(across-1,floor((x-origin)/size)));
  for(const b of layout.buildings){
    if(b.type!=='house')continue;
    const margin=b.r+patch.spacing;
    const left=column(b.x-margin,patch.points[0]),right=column(b.x+margin,patch.points[0]);
    const top=column(b.z-margin,patch.points[2]),bottom=column(b.z+margin,patch.points[2]);
    for(let j=top;j<=bottom;j++)for(let i=left;i<=right;i++)fixed.add(j*across+i);
  }
  return fixed;
}
export function createTileMeshPlan(patch,planTerrainLOD,layout){
  check(typeof planTerrainLOD==='function','edge planner');
  const indices=new Uint16Array(side*side*6);
  const templates=new Map(),previous=new Map();
  const fixed=foundationTiles(patch,layout),referenceOnly=Object.freeze([0]);
  let last='',count=0,rewrites=0;
  // Caller supplies conservative view depth and visibility for the current camera.
  function update(measure,viewportHeight,fovY,targetPixels){
    const tiles=[];
    for(const tile of patch.tiles){
      const depth=measure(tile);
      if(depth===null)continue;
      const key=tile.y*tilesAcross+tile.x;
      const t={x:tile.x,y:tile.y,errors:fixed.has(key)?referenceOnly:tile.errors,distance:depth};
      if(previous.has(key))t.previousLevel=previous.get(key);
      tiles.push(t);
    }
    const plan=planTerrainLOD({tiles,viewportHeight,fovY,baseSegments:segments,targetPixels,hysteresis:.18});
    const signature=plan.tiles.map(t=>[t.x,t.y,t.level].join(',')).join('/');
    const changed=signature!==last;
    if(changed){
      count=0;last=signature;rewrites++;
      for(const t of plan.tiles){
        previous.set(t.y*tilesAcross+t.x,t.level);
        const key=t.segments+':'+t.stitch.join('.');
        if(!templates.has(key))templates.set(key,stitchGrid(t.segments,t.stitch));
        const n=t.segments+1,stride=1<<t.level,origin=(t.y*width+t.x)*segments;
        for(const id of templates.get(key))indices[count++]=origin+stride*(id%n+floor(id/n)*width);
      }
    }
    return {tiles:plan.tiles,count,changed,rewrites,triangles:count/3,full:side*side*2};
  }
  return Object.freeze({indices,update});
}

// Canonical district records. The renderer can reduce model detail, never
// reroll the skyline, vary the number of wards or move buildings with quality.
export function planDistricts(patch){
  const rng=random(patch.seed*17+3),wards=[],buildings=[];
  const tau=2*Math.PI;
  function add(x,y,z,r,h,type,yaw=0){
    const id=buildings.length;
    const depth=type==='house'?max(4,.8*r):.5;
    buildings.push(Object.freeze({id,x,y,z,r,h,type,yaw,depth,
      bound:hypot(r*1.65,(h+depth)*.5),shade:.83+.17*rng()}));
  }
  for(let i=1;i<16;i++){
    const a=tau*i/16;
    add(61*sin(a),21.5,-112+61*cos(a),8,35+(i%2)*20,'spire',a);
  }
  for(let i=0;i<6;i++){
    const a=tau*(i+.5)/6;
    add(34*sin(a),21.5,-112+34*cos(a),10,80+(i%2)*14,'spire',a);
  }
  add(0,21.5,-112,17.5,166,'spire');
  for(let i=0;i<14;i++){
    const angle=(i+.5)*tau/14;
    const x=235*sin(angle),z=235*cos(angle)-112,radius=38+8*rng();
    wards.push(Object.freeze({x,z,angle,radius}));
    add(x,1.4,z,8,37+rng()*57,'spire',angle);
    for(let j=0;j<11;j++){
      const a=j*tau/11+angle;
      add(x+radius*.66*sin(a),1.4,z+radius*.66*cos(a),3+rng()*2.5,10+rng()*23,
        j%4===0?'spire':'block',a);
    }
  }
  // The outer town follows buildable dry terraces. No detached towers at sea.
  for(let j=-29;j<=29;j++)for(let i=-29;i<=29;i++){
    const x=(i+.34*rng()-.17)*25,z=(j+.34*rng()-.17)*25-112;
    const distance=hypot(x,z+112);
    if(distance<377||distance>744||i%7===0||j%8===0)continue;
    const y=patch.ground(x,z),r=4.1+rng()*3.2;
    if(y<WATER_Y+3||y>76)continue;
    const grades=[[-r,r],[r,r],[r,-r],[-r,-r]].map(([a,b])=>patch.ground(x+a,z+b));
    if(min(...grades)<WATER_Y+.5||max(...grades)-min(...grades)>4.2)continue;
    const tall=rng()<.068;
    add(x,y,z,r,tall?30+rng()*42:7+rng()*16,'house',(i%2)*Math.PI/2);
  }
  return Object.freeze({wards:Object.freeze(wards),buildings:Object.freeze(buildings)});
}

/** Camera adapter supplies a visibility and projected-distance test. */
export function createDistrictLOD(district,selectLodLevel){
  check(typeof selectLodLevel==='function','building selector');
  const {buildings}=district;
  const previous=new Int8Array(buildings.length).fill(-1),levels=new Int8Array(buildings.length).fill(-1);
  let writes=0;
  return Object.freeze({
    levels,
    update(measure,low=false){
      let changed=false;
      const counts=[0,0,0];
      for(const b of buildings){
        const d=measure(b);
        check(d===null||Number.isFinite(d)&&d>=0,'building distance');
        let level=-1;
        if(d!==null){
          // The selector only controls detail. Visibility is a separate
          // conservative frustum test and never a graphics-quality lottery.
          level=selectLodLevel(d*(low?1.48:1),[33,71],1e9,previous[b.id],.1);
          check(level===0||level===1||level===2,'building level');
          previous[b.id]=level;
          counts[level]++;
        }
        if(levels[b.id]!==level){changed=true;levels[b.id]=level;}
      }
      if(changed)writes++;
      return {counts,changed,writes,visible:counts[0]+counts[1]+counts[2],total:buildings.length};
    }
  });
}
