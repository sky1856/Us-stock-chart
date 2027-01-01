import {supportPolygon} from './darkengine_flight_support_polygon_v1.js';
// Linear inverted pendulum approximation, level ground, constant COM height.
export function diagnoseBalance({contacts,center,velocity,height,gravity=9.81}={}){
 const valid=p=>Array.isArray(p)&&p.length===2&&Array.from(p).every(Number.isFinite);
 if(!valid(center)||!valid(velocity)||!Number.isFinite(height)||height<=0||!Number.isFinite(gravity)||gravity<=0)throw new RangeError('balance');
 const horizon=Math.sqrt(height/gravity);
 const capture=center.map((x,i)=>x+velocity[i]*horizon);
 const staticState=supportPolygon(contacts,center),dynamicState=supportPolygon(contacts,capture);
 return Object.freeze({capture:Object.freeze(capture),staticStable:staticState.stable,dynamicStable:dynamicState.stable,margin:dynamicState.margin,requiresStep:!dynamicState.stable});
}
