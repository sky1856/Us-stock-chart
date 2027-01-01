import {queryFootPlacement} from './darkengine_flight_foot_placement_v1.js';
// Existing walker owns IK, gait and sole clearance. This bridge is read-only.
export function inspectWalkerTerrain(walker,heightAt,{reach=6,maxSlope=15}={}){
 if(!walker?.pose||!Array.isArray(walker.pose.legs)||walker.pose.legs.length!==2||typeof heightAt!=='function')throw new TypeError('walker bridge');
 const pose=walker.pose;
 const feet=pose.legs.map(l=>{
  const result=queryFootPlacement({target:[l.foot.x,l.foot.y,l.foot.z],hip:l.hip,heightAt,reach,maxSlope});
  return Object.freeze({planted:l.planted,placement:result,ikError:l.error});
 });
 return Object.freeze({feet:Object.freeze(feet),safe:!walker.status?.fault&&feet.every(f=>!f.planted||f.placement.status==='valid'),fault:walker.status?.fault??null});
}
