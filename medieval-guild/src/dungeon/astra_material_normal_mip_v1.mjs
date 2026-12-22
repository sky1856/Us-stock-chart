// CPU reference: linear tangent-space unit normals + perceptual roughness in [0,1].
// Box-filter the original vector and squared roughness moments, then encode each mip.
// The variance-to-roughness coefficient is heuristic; renderer calibration is required.
export const MODULE_ID='astra_material_normal_mip_v1';
export const MODULE_VERSION='1.0.0';
export const BLOCK_META=Object.freeze({id:MODULE_ID,version:MODULE_VERSION,kind:'pure',deps:Object.freeze([])});
const power=n=>Number.isSafeInteger(n)&&n>=1&&n<=512&&(n&(n-1))===0;
const array=x=>Array.isArray(x)||x instanceof Float32Array||x instanceof Float64Array;
const clamp=x=>Math.max(0,Math.min(1,x));
export function bakeNormalRoughnessMips({width,height,normals,roughness,varianceScale=1}={}){
 if(!power(width)||!power(height)||!array(normals)||!array(roughness)||normals.length!==width*height*3||roughness.length!==width*height||!Number.isFinite(varianceScale)||varianceScale<0||varianceScale>4)throw new RangeError('configuration');
 let w=width,h=height,m=new Float64Array(w*h*4);const levels=[];
 for(let i=0;i<w*h;i++){
  const x=normals[i*3],y=normals[i*3+1],z=normals[i*3+2],r=roughness[i],len=Math.hypot(x,y,z);
  if(![x,y,z,r].every(Number.isFinite)||z<0||r<0||r>1||Math.abs(len-1)>1e-5)throw new RangeError('invalid texel');
  m.set([x/len,y/len,z/len,r*r],i*4);
 }
 while(true){
  const out=new Float32Array(w*h*4);
  for(let i=0;i<w*h;i++){
   const j=i*4,x=m[j],y=m[j+1],z=m[j+2],len=Math.hypot(x,y,z);
   if(len>1e-12){out[j]=x/len;out[j+1]=y/len;out[j+2]=z/len;}else out[j+2]=1;
   out[j+3]=Math.sqrt(clamp(m[j+3]+varianceScale*(1-clamp(len))));
  }
  levels.push(Object.freeze({width:w,height:h,data:out}));
  if(w===1&&h===1)break;
  const nw=Math.max(1,w/2),nh=Math.max(1,h/2),sx=w/nw,sy=h/nh,next=new Float64Array(nw*nh*4);
  for(let y=0;y<nh;y++)for(let x=0;x<nw;x++){
   const j=(y*nw+x)*4;
   for(let dy=0;dy<sy;dy++)for(let dx=0;dx<sx;dx++){
    const k=((y*sy+dy)*w+x*sx+dx)*4;
    for(let c=0;c<4;c++)next[j+c]+=m[k+c]/(sx*sy);
   }
  }
  w=nw;h=nh;m=next;
 }
 return Object.freeze(levels);
}
