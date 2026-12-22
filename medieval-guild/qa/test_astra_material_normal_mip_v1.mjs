import assert from 'node:assert/strict';
import {bakeNormalRoughnessMips} from '../src/dungeon/astra_material_normal_mip_v1.mjs';
let checks=0;const eq=(a,b)=>{assert.equal(a,b);checks++};const near=(a,b,t=1e-6)=>{assert.ok(Math.abs(a-b)<=t,a+' != '+b);checks++};const throws=f=>{assert.throws(f);checks++};
const make=(w,h,n=[0,0,1],r=.4)=>({width:w,height:h,normals:Array.from({length:w*h},()=>n).flat(),roughness:Array(w*h).fill(r)});
let levels=bakeNormalRoughnessMips(make(4,2));eq(levels.length,3);eq(levels[1].width,2);eq(levels[1].height,1);
for(const l of levels)for(let i=0;i<l.width*l.height;i++){near(l.data[i*4],0);near(l.data[i*4+1],0);near(l.data[i*4+2],1);near(l.data[i*4+3],.4);}
const opposing={width:2,height:1,normals:[1,0,0,-1,0,0],roughness:[0,0]};
levels=bakeNormalRoughnessMips(opposing);near(levels[1].data[2],1);near(levels[1].data[3],1);
near(bakeNormalRoughnessMips({...opposing,varianceScale:0})[1].data[3],0);
const rough={...make(2,1),roughness:[0,1]};near(bakeNormalRoughnessMips(rough)[1].data[3],Math.sqrt(.5));
for(const o of [{width:3},{height:0},{varianceScale:-1},{varianceScale:5},{normals:[0,0,0]},{roughness:[NaN]},{roughness:[2]}])throws(()=>bakeNormalRoughnessMips({...make(1,1),...o}));
throws(()=>bakeNormalRoughnessMips({...make(1,1),normals:[0,0,-1]}));
for(let seed=0;seed<100;seed++){
 const w=8,h=4,normals=[],roughness=[];let x=0,y=0,z=0,rs=0;
 for(let i=0;i<w*h;i++){const angle=(seed*17+i*23)*.31,t=(i%5)/5;const a=[Math.cos(angle)*t,Math.sin(angle)*t,Math.sqrt(1-t*t)];normals.push(...a);x+=a[0];y+=a[1];z+=a[2];const r=(i+seed)%11/10;roughness.push(r);rs+=r*r;}
 const result=bakeNormalRoughnessMips({width:w,height:h,normals,roughness});const final=result.at(-1).data,len=Math.hypot(x,y,z);
 near(final[0],x/len);near(final[1],y/len);near(final[2],z/len);near(final[3],Math.sqrt(Math.min(1,rs/(w*h)+1-len/(w*h))));
 for(const l of result)for(let i=0;i<l.width*l.height;i++){const j=i*4;near(Math.hypot(l.data[j],l.data[j+1],l.data[j+2]),1);eq(l.data[j+3]>=0&&l.data[j+3]<=1,true);}
}
console.log('ASTRA material mip checks: '+checks);
