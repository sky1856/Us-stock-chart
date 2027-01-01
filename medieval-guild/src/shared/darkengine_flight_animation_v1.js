// Normalized visual tracks. Host retains authoritative collision and docking state.
const validTime=dt=>Number.isFinite(dt)&&dt>=0&&dt<=.25;
const approach=(value,target,delta)=>value<target?Math.min(target,value+delta):Math.max(target,value-delta);
const ease=t=>t*t*(3-2*t);
export function createFlightAnimation({doorSeconds=2,latchSeconds=.6}={}){
 if(![doorSeconds,latchSeconds].every(x=>Number.isFinite(x)&&x>0))throw new RangeError('duration');
 let door=0,latch=0,sequence=null;
 function step(dt,{openDoor=false,passageClear=false,captureRequest=null,docked=false}={}){
  if(!validTime(dt))throw new RangeError('dt');
  // A blocked doorway stops closing at its current position.
  if(openDoor===true)door=approach(door,1,dt/doorSeconds);
  else if(passageClear===true)door=approach(door,0,dt/doorSeconds);
  const request=captureRequest;
  const key=request&&typeof request.vehicleId==='string'&&typeof request.portId==='string'&&Number.isSafeInteger(request.frame)&&request.frame>=0
   ?JSON.stringify([request.vehicleId,request.portId,request.frame]):null;
  if(docked===true){latch=1;}
  else if(key!==null){
   if(key!==sequence)latch=0;
   latch=approach(latch,1,dt/latchSeconds);
  }else latch=approach(latch,0,dt/latchSeconds);
  sequence=key;
  return snapshot();
 }
 function snapshot(){return Object.freeze({doorProgress:door,doorPose:ease(door),doorOpen:door===1,
  latchProgress:latch,latchPose:ease(latch),visualCaptureReady:sequence!==null&&latch===1});}
 return Object.freeze({step,snapshot});
}
