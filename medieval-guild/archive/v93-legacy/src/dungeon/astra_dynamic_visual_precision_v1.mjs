// CPU precision selection for bounded scalar data blocks; not shader arithmetic.
// Host must certify visual-only classification and downstream error amplification.
// Authoritative data (physics/combat/replay/save) is always binary64, unchanged.
// Visual values must pass individual abs+relative tolerance after reconstruction.
// Binary16 returned as Uint16Array bit patterns, NOT a normalized integer attribute.
// Caller owns returned mutable typed array; no GPU support is inferred.
export const MODULE_ID='astra_dynamic_visual_precision_v1';
export const MODULE_VERSION='1.0.0';
export const BLOCK_META=Object.freeze({id:MODULE_ID,version:MODULE_VERSION,kind:'pure',deps:Object.freeze([])});
function own(o,k){if(!o||typeof o!=='object')throw new RangeError('invalid record');const d=Object.getOwnPropertyDescriptor(o,String(k));if(!d||!Object.prototype.hasOwnProperty.call(d,'value'))throw new RangeError('invalid data field');return d.value;}
function halfPositive(bits){
 const exp=(bits>>>10)&31,m=bits&1023;
 return exp===0?m*2**-24:exp===31?(m?NaN:Infinity):(1+m/1024)*2**(exp-15);
}
export function decodeBinary16(bits){
 if(!Number.isInteger(bits)||bits<0||bits>65535)throw new RangeError('invalid binary16');
 const v=halfPositive(bits&32767);return bits&32768?-v:v;
}
function encodeHalf(x){
 const sign=x<0||Object.is(x,-0)?32768:0,v=Math.abs(x);
 // No overflow saturation: values outside the finite half range fall back.
 if(v>65504)return null;
 // Monotone binary search over finite positive half encodings, ties-to-even.
 let lo=0,hi=31743;
 while(lo<hi){const m=(lo+hi)>>>1;if(halfPositive(m)<v)lo=m+1;else hi=m;}
 let bits=lo;
 if(lo>0){const a=v-halfPositive(lo-1),b=halfPositive(lo)-v;if(a<b||(a===b&&((lo-1)&1)===0))bits=lo-1;}
 return sign|bits;
}
export function chooseVisualPrecision(input){
 const domain=own(input,'domain'),values=own(input,'values'),half=own(input,'allowBinary16'),single=own(input,'allowBinary32'),abs=own(input,'absoluteTolerance'),rel=own(input,'relativeTolerance');
 if(!['visual','authoritative'].includes(domain)||!Array.isArray(values)||values.length>65536||typeof half!=='boolean'||typeof single!=='boolean'||!Number.isFinite(abs)||abs<0||abs>1e30||!Number.isFinite(rel)||rel<0||rel>1)throw new RangeError('invalid precision settings');
 const raw=new Float64Array(values.length);
 for(let i=0;i<raw.length;i++){const v=own(values,i);if(!Number.isFinite(v)||Math.abs(v)>1e30)throw new RangeError('invalid scalar');raw[i]=v;}
 function trial(format){
  const data=format==='binary16'?new Uint16Array(raw.length):new Float32Array(raw.length);
  let maxError=0;
  for(let i=0;i<raw.length;i++){
   const x=raw[i];let y;
   if(format==='binary16'){const bits=encodeHalf(x);if(bits===null)return null;data[i]=bits;y=decodeBinary16(bits);}
   else{data[i]=x;y=data[i];}
   const error=Math.abs(x-y);
   if(!Number.isFinite(y)||error>abs+rel*Math.abs(x)||(x===0&&!Object.is(x,y)))return null;
   maxError=Math.max(maxError,error);
  }
  return Object.freeze({format,data,bytes:data.byteLength,maxError,exact:maxError===0});
 }
 if(domain==='visual'){
  if(half){const r=trial('binary16');if(r)return r;}
  if(single){const r=trial('binary32');if(r)return r;}
 }
 return Object.freeze({format:'binary64',data:raw,bytes:raw.byteLength,maxError:0,exact:true});
}
