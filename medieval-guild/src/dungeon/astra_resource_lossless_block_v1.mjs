// Lossless byte blocks for CPU cache/transport, not GPU texture compression.
// Header: magic ASB1, mode (0 raw, 1 runs/literals), uint32 LE raw size,
// uint32 LE CRC32 of raw bytes. Run tags 128..255 encode 3..130 repeats;
// literal tags 0..127 encode 1..128 bytes. No external dependencies.
// CRC32 detects accidental damage; not authentication. Untrusted inputs
// require an externally authenticated envelope if authenticity is necessary.
export const MODULE_ID='astra_resource_lossless_block_v1';
export const MODULE_VERSION='1.0.0';
export const BLOCK_META=Object.freeze({id:MODULE_ID,version:MODULE_VERSION,kind:'pure',deps:Object.freeze([])});
const HEADER=13,MAX=16*1024*1024;
const table=new Uint32Array(256);
for(let i=0;i<256;i++){let c=i;for(let j=0;j<8;j++)c=(c>>>1)^((c&1)?0xedb88320:0);table[i]=c>>>0;}
function crc(a){let c=0xffffffff;for(let i=0;i<a.length;i++)c=(c>>>8)^table[(c^a[i])&255];return (c^0xffffffff)>>>0;}
function limit(n){if(!Number.isSafeInteger(n)||n<0||n>MAX)throw new RangeError('invalid byte limit');return n;}
// Use intrinsic typed array accessors, reject shared memory and detached data.
const proto=Object.getPrototypeOf(Uint8Array.prototype);
const lengthOf=Object.getOwnPropertyDescriptor(proto,'length').get;
const bufferOf=Object.getOwnPropertyDescriptor(proto,'buffer').get;
const offsetOf=Object.getOwnPropertyDescriptor(proto,'byteOffset').get;
const tagOf=Object.getOwnPropertyDescriptor(proto,Symbol.toStringTag).get;
function snapshot(input,max){
 if(!ArrayBuffer.isView(input)||tagOf.call(input)!=='Uint8Array')throw new TypeError('expected Uint8Array');
 const b=bufferOf.call(input),n=lengthOf.call(input),offset=offsetOf.call(input);
 // ArrayBuffer.prototype.byteLength getter rejects SharedArrayBuffer.
 Object.getOwnPropertyDescriptor(ArrayBuffer.prototype,'byteLength').get.call(b);
 if(n>max)throw new RangeError('input exceeds limit');
 return new Uint8Array(new Uint8Array(b,offset,n));
}
export function encodeResourceBlock(input,maxBytes=MAX){
 const a=snapshot(input,limit(maxBytes)),n=a.length;
 // Bounded temporary output: stop when compressed form cannot beat raw.
 const temp=new Uint8Array(n);let i=0,w=0,compressed=true;
 function runAt(p){let k=1;while(k<130&&p+k<n&&a[p+k]===a[p])k++;return k;}
 while(i<n){
  const run=runAt(i);
  if(run>=3){
   if(w+2>=n){compressed=false;break;}
   temp[w++]=128+run-3;temp[w++]=a[i];i+=run;
  }else{
   const start=i;i+=Math.min(run,128);
   while(i<n&&i-start<128){const r=runAt(i);if(r>=3)break;i+=Math.min(r,128-(i-start));}
   const count=i-start;
   if(w+1+count>=n){compressed=false;break;}
   temp[w++]=count-1;temp.set(a.subarray(start,i),w);w+=count;
  }
 }
 if(n===0)compressed=false;
 const out=new Uint8Array(HEADER+(compressed?w:n)),v=new DataView(out.buffer);
 out.set([65,83,66,49]);out[4]=compressed?1:0;
 v.setUint32(5,n,true);v.setUint32(9,crc(a),true);
 out.set(compressed?temp.subarray(0,w):a,HEADER);return out;
}
export function decodeResourceBlock(input,maxBytes=MAX){
 const max=limit(maxBytes),a=snapshot(input,max+HEADER);
 if(a.length<HEADER||a[0]!==65||a[1]!==83||a[2]!==66||a[3]!==49||a[4]>1)throw new RangeError('invalid block header');
 const v=new DataView(a.buffer),n=v.getUint32(5,true),checksum=v.getUint32(9,true);
 if(n>max)throw new RangeError('decoded limit exceeded');
 if(a[4]===0){
  if(a.length!==HEADER+n)throw new RangeError('invalid raw size');
  const out=a.slice(HEADER);if(crc(out)!==checksum)throw new RangeError('checksum mismatch');return out;
 }
 if(a.length-HEADER>=n)throw new RangeError('invalid compressed size');
 const out=new Uint8Array(n);let i=HEADER,w=0;
 while(i<a.length){
  const tag=a[i++],count=tag<128?tag+1:tag-128+3;
  if(w+count>n)throw new RangeError('decoded overflow');
  if(tag<128){if(i+count>a.length)throw new RangeError('truncated literal');out.set(a.subarray(i,i+count),w);i+=count;}
  else{if(i>=a.length)throw new RangeError('truncated run');out.fill(a[i++],w,w+count);}
  w+=count;
 }
 if(w!==n||crc(out)!==checksum)throw new RangeError('size/checksum mismatch');
 return out;
}
