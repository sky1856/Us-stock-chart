// ASTRA Performance Core v1.0 — pure policy, no renderer mutation.
// Host supplies elapsed frame ms; optional GPU timings are separate diagnostics.
// Quality levels 0..N-1 (0 highest). Decisions apply only at host safe points.
export const MODULE_ID='astra_performance_core_v49';
export const MODULE_VERSION='1.0.0';
export const BLOCK_META=Object.freeze({id:MODULE_ID,version:MODULE_VERSION,kind:'pure',deps:Object.freeze([])});
const int=(v,k,lo,hi)=>{if(!Number.isInteger(v)||v<lo||v>hi)throw new RangeError(k);return v;};
const num=(v,k,lo,hi)=>{if(!Number.isFinite(v)||v<lo||v>hi)throw new RangeError(k);return v;};
export function createAdaptiveQuality({levels=4,targetFps=60,window=60,downRatio=1.12,upRatio=.78,downWindows=2,upWindows=4,cooldownFrames=120,severeRatio=2.5,severeFrames=3,initialLevel=0}={}){
 int(levels,'levels',2,16);num(targetFps,'targetFps',15,240);int(window,'window',8,600);
 num(downRatio,'downRatio',1.01,3);num(upRatio,'upRatio',.1,.99);int(downWindows,'downWindows',1,20);int(upWindows,'upWindows',1,20);
 int(cooldownFrames,'cooldownFrames',0,10000);num(severeRatio,'severeRatio',1.5,20);int(severeFrames,'severeFrames',1,60);int(initialLevel,'initialLevel',0,levels-1);
 const budget=1000/targetFps,frames=new Float64Array(window),gpu=new Float64Array(window);
 let level=initialLevel,n=0,gn=0,frame=0,lastChange=-cooldownFrames,down=0,up=0,severe=0,p95=null,gpuP95=null,changes=0;
 const percentile=(arr,count)=>{arr.subarray(0,count).sort();const pos=(count-1)*.95,i=Math.floor(pos);return arr[i]+(arr[Math.ceil(pos)]-arr[i])*(pos-i);};
 function clear(){n=gn=down=up=severe=0;p95=gpuP95=null;}
 function change(next,reason){if(next===level)return null;const prev=level;level=next;lastChange=frame;changes++;clear();return Object.freeze({previous:prev,level,reason,frame});}
 function sample(frameMs,gpuMs=null){
  num(frameMs,'frameMs',0,60000);if(gpuMs!==null)num(gpuMs,'gpuMs',0,60000);
  frame++;frames[n++]=frameMs;if(gpuMs!==null)gpu[gn++]=gpuMs;
  severe=frameMs>=budget*severeRatio?severe+1:0;
  // Emergency downshift bypasses cooldown, never upshifts. Clear history.
  if(severe>=severeFrames&&level<levels-1)return change(level+1,'severe');
  if(n<window)return null;
  p95=percentile(frames,n);gpuP95=gn?percentile(gpu,gn):null;n=gn=0;
  if(p95>budget*downRatio){down++;up=0;}else if(p95<budget*upRatio){up++;down=0;}else{down=up=0;}
  if(frame-lastChange<cooldownFrames)return null;
  if(down>=downWindows&&level<levels-1)return change(level+1,'sustained-over-budget');
  if(up>=upWindows&&level>0)return change(level-1,'sustained-headroom');
  return null;
 }
 function resetHistory(){clear();lastChange=frame;}
 function inspect(){return Object.freeze({level,levels,targetFps,budgetMs:budget,frame,changes,p95,gpuP95,samples:n,cooldownRemaining:Math.max(0,cooldownFrames-(frame-lastChange))});}
 return Object.freeze({sample,resetHistory,inspect});
}
// Fixed-step planning. Explicitly reports time dropped under overload.
// Host executes exactly steps at stepSeconds and uses alpha only for rendering.
// Host resets after pause; do not feed display interpolation into physics.
export function createFixedStepPlanner({hz=60,maxSteps=5,maxFrameSeconds=.25}={}){
 num(hz,'hz',10,240);int(maxSteps,'maxSteps',1,120);num(maxFrameSeconds,'maxFrameSeconds',.001,10);
 const step=1/hz;let remainder=0,totalSteps=0,totalDropped=0;
 function advance(dt){
  num(dt,'dt',0,86400);const accepted=Math.min(dt,maxFrameSeconds),available=remainder+accepted;
  const whole=Math.floor(available/step+1e-10),steps=Math.min(whole,maxSteps);
  remainder=Math.max(0,available-whole*step);
  const dropped=Math.max(0,dt-accepted)+(whole-steps)*step;
  totalSteps+=steps;totalDropped+=dropped;
  return Object.freeze({steps,stepSeconds:step,alpha:Math.min(1,remainder/step),droppedSeconds:dropped,totalSteps,totalDropped});
 }
 function reset(){remainder=totalSteps=totalDropped=0;}
 return Object.freeze({advance,reset,inspect:()=>Object.freeze({remainder,totalSteps,totalDropped,stepSeconds:step})});
}
