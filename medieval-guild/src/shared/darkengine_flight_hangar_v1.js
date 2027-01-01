// Host supplies authoritative proximity, clearance and motion observations.
export function createHangarSession({vehicleId,pilotId}={}){
 if(typeof vehicleId!=='string'||!vehicleId.trim()||typeof pilotId!=='string'||!pilotId.trim())throw new TypeError('identity');
 let state='parked',aboard=false,revision=0;
 function command(action,obs={}){
  const {speed,distance,doorOpen,clearance,grounded}=obs;
  const stationary=Number.isFinite(speed)&&speed>=0&&speed<=.1;
  const near=Number.isFinite(distance)&&distance>=0&&distance<=2;
  let next=state,occupant=aboard;
  if(action==='board'&&state==='parked'&&!aboard&&stationary&&near&&grounded===true&&obs.pilotId===pilotId)occupant=true;
  else if(action==='exit'&&state==='parked'&&aboard&&stationary&&near&&grounded===true&&obs.pilotId===pilotId)occupant=false;
  else if(action==='depart'&&state==='parked'&&aboard&&stationary&&doorOpen===true&&clearance===true)next='departing';
  else if(action==='departed'&&state==='departing'&&obs.outside===true)next='outside';
  else if(action==='return'&&state==='outside'&&aboard&&near&&doorOpen===true&&clearance===true)next='arriving';
  else if(action==='park'&&state==='arriving'&&stationary&&grounded===true&&obs.inside===true)next='parked';
  else return false;
  state=next;aboard=occupant;revision++;return true;
 }
 return Object.freeze({command,get state(){return Object.freeze({vehicleId,pilotId,state,aboard,revision});}});
}
