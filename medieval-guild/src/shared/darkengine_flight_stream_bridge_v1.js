// Host owns flight stepping and renderer. Bridge serializes scene requests.
export function createFlightStreamBridge({session,stream,site,preload=async()=>{}}){
 if(!session?.snapshot||!session?.predict||!stream?.go||typeof site!=='string'||!site||typeof preload!=='function')throw new TypeError('bridge');
 let pending=null,closed=false,epoch=0;
 async function sync(){
  if(closed)return false;
  if(pending)return pending;
  const token=epoch;
  const task=Promise.resolve().then(async()=>{
   if(closed||token!==epoch)return false;
   const state=session.snapshot();
   const layer=state.layer;
   if(stream.state?.layer!==layer||stream.state?.site!==site){
    if(!await stream.go({layer,site}))return false;
   }
   if(closed||token!==epoch)return false;
   await preload(session.predict(5));
   return !closed&&token===epoch;
  });
  pending=task;
  try{return await task;}finally{if(pending===task)pending=null;}
 }
 return Object.freeze({sync,close(){if(closed)return false;closed=true;epoch++;return true;},get busy(){return pending!==null;}});
}
