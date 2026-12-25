// CPU reference contract, linear RGB [0,65504], normalized UV, positive linear depth.
const finite=Number.isFinite;
function vector(v,n,lo,hi){return Array.isArray(v)&&v.length===n&&Array.from(v).every(x=>finite(x)&&x>=lo&&x<=hi);}
function halton(i,b){let f=1,r=0;while(i){f/=b;r+=f*(i%b);i=Math.floor(i/b);}return r;}
export function temporalJitter(frame,width,height){
 if(!Number.isSafeInteger(frame)||frame<0||![width,height].every(v=>Number.isSafeInteger(v)&&v>0))throw TypeError('invalid jitter input');
 const i=frame%16+1;return [(halton(i,2)-.5)/width,(halton(i,3)-.5)/height];
}
export function previousUV(uv,motion){
 if(!vector(uv,2,0,1)||!vector(motion,2,-2,2))throw TypeError('invalid UV');
 const p=uv.map((v,i)=>v-motion[i]);return p.every(v=>v>=0&&v<=1)?p:null;
}
export function resolveTemporal({current,history,neighbors,expectedDepth,historyDepth,historyWeight=.9,depthTolerance=.01,reset=false}){
 const rgb=v=>vector(v,3,0,65504);
 if(!rgb(current)||!finite(historyWeight)||historyWeight<0||historyWeight>1||!finite(depthTolerance)||depthTolerance<0||depthTolerance>1||typeof reset!=='boolean')throw TypeError('invalid resolve input');
 if(reset||!rgb(history)||!finite(expectedDepth)||!finite(historyDepth)||expectedDepth<=0||historyDepth<=0||Math.abs(expectedDepth-historyDepth)>depthTolerance*expectedDepth)return {color:current.slice(),accepted:false};
 if(!Array.isArray(neighbors)||neighbors.length<1||neighbors.length>9||!Array.from(neighbors).every(rgb))throw TypeError('invalid neighborhood');
 return {accepted:true,color:current.map((v,i)=>{const samples=[v,...neighbors.map(c=>c[i])];const h=Math.max(Math.min(...samples),Math.min(Math.max(...samples),history[i]));return v*(1-historyWeight)+h*historyWeight;})};
}
