import {surfaceFrame} from './darkengine_world_stream_v1.js';
export function createFlightSurfaceAdapter(site){
 const frame=surfaceFrame(site);
 function project(position){
  const local=frame.fromBody(position);
  const within=local.every(n=>Math.abs(n)<=100000);
  return Object.freeze({local,within});
 }
 function apply(stream,snapshot){
  if(!stream?.setView||!snapshot?.position)throw new TypeError('adapter');
  if(stream.target||stream.state?.site!==site.id||stream.state?.layer!=='ground')return false;
  const p=project(snapshot.position);
  return p.within&&stream.setView(undefined,p.local);
 }
 return Object.freeze({project,apply});
}
