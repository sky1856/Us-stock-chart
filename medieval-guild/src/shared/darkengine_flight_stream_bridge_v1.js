// Host owns flight stepping and renderer. Bridge serializes scene requests.
export function createFlightStreamBridge({session,stream,site,preload=async()=>{}}){
 if(!session?.snapshot||!session?.predict||!stream?.go||typeof site!=='string'||!site||typeof preload!=='function')throw new TypeError('bridge');
 let pending=null,closed=false,epoch=0;
 async function sync(){
  if(closed)return false;
  if(pending)return pending;
  const token=epoch;
  const task=Promise.resolve().then(async()=>{
   const alive=()=>!closed&&token===epoch;
   const matches=layer=>stream.state?.layer===layer&&stream.state?.site===site;
   // Reconcile against the latest flight phase after every asynchronous operation.
   // Bound work under continuous phase churn; the next sync may retry.
   for(let attempt=0;attempt<8;attempt++){
    if(!alive())return false;
    const layer=session.snapshot().layer;
    if(!matches(layer)){
     if(!await stream.go({layer,site}))return false;
     if(!alive())return false;
     if(session.snapshot().layer!==layer)continue;
     if(!matches(layer))return false;
    }
    if(!alive())return false;
    if(session.snapshot().layer!==layer)continue;
    await preload(session.predict(5));
    if(!alive())return false;
    if(session.snapshot().layer===layer&&matches(layer))return true;
   }
   return false;
  });
  pending=task;
  try{return await task;}finally{if(pending===task)pending=null;}
 }
 return Object.freeze({sync,close(){if(closed)return false;closed=true;epoch++;return true;},get busy(){return pending!==null;}});
}
