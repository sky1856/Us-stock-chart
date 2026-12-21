// Logical texture payload, not driver VRAM. No row alignment, metadata or staging.
const formats=Object.freeze({r8:[1,1,1],rg8:[1,1,2],rgba8:[1,1,4],rgba16f:[1,1,8],rgba32f:[1,1,16],bc1:[4,4,8],bc3:[4,4,16],bc7:[4,4,16],etc2rgba:[4,4,16],astc6x6:[6,6,16]});
export function textureFootprint({width,height,format,layers=1,mips=1,samples=1}){
 const valid=n=>Number.isSafeInteger(n)&&n>=1&&n<=32768;
 if(![width,height,layers,mips,samples].every(valid)||typeof format!=='string'||!Object.hasOwn(formats,format)||![1,2,4,8].includes(samples)||mips>1+Math.floor(Math.log2(Math.max(width,height))))throw TypeError('invalid texture descriptor');
 const [bw,bh,bytes]=formats[format];
 if(samples>1&&(mips!==1||bw!==1))throw TypeError('invalid multisample layout');
 let total=0;const levels=[];
 for(let i=0;i<mips;i++){
 const w=Math.max(1,Math.floor(width/2**i)),h=Math.max(1,Math.floor(height/2**i));
 const size=Math.ceil(w/bw)*Math.ceil(h/bh)*bytes*layers*samples;
 total+=size;if(!Number.isSafeInteger(total))throw RangeError('unsafe footprint');
 levels.push(size);
 }
 return {bytes:total,levels};
}
