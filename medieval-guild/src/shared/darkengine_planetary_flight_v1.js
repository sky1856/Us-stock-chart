// Body-fixed spherical flight navigation, metres, Y up. No physics integration.
export const VERSION='1.0.0';
const finite=(v)=>typeof v==='number'&&Number.isFinite(v);
const vector=v=>{if(!Array.isArray(v)||v.length!==3||!v.every(finite))throw new RangeError('vector');return v;};
export function createFlightCore({radius,atmosphere,groundBand=2000,hysteresis=100}={}){
 if(![radius,atmosphere,groundBand,hysteresis].every(finite)||radius<10000||radius>1e8||groundBand<=0||atmosphere<=groundBand||hysteresis<=0||hysteresis>=groundBand||2*hysteresis>=atmosphere-groundBand)throw new RangeError('configuration');
 function locate(position){
  const [x,y,z]=vector(position),r=Math.hypot(x,y,z);
  if(!finite(r)||r===0)throw new RangeError('position');
  return Object.freeze({altitude:r-radius,latitude:Math.atan2(y,Math.hypot(x,z))*180/Math.PI,longitude:Math.atan2(x,z)*180/Math.PI});
 }
 function position({latitude,longitude,altitude}={}){
  if(![latitude,longitude,altitude].every(finite)||Math.abs(latitude)>90||Math.abs(longitude)>180||radius+altitude<=0||!finite(radius+altitude))throw new RangeError('coordinates');
  const a=latitude*Math.PI/180,b=longitude*Math.PI/180,r=radius+altitude;
  return Object.freeze([r*Math.cos(a)*Math.sin(b),r*Math.sin(a),r*Math.cos(a)*Math.cos(b)]);
 }
 function classify(altitude,previous=null){
  if(!finite(altitude)||![null,'space','atmosphere','ground'].includes(previous))throw new RangeError('state');
  const upper=atmosphere+(previous==='space'?-hysteresis:previous===null?0:hysteresis);
  const lower=groundBand+(previous==='ground'?hysteresis:previous===null?0:-hysteresis);
  return altitude>=upper?'space':altitude<=lower?'ground':'atmosphere';
 }
 function sample(point,previous=null){
  const location=locate(point);
  const phase=classify(location.altitude,previous);
  return Object.freeze({...location,phase,layer:phase==='ground'?'ground':'planet',belowReferenceSurface:location.altitude<0});
 }
 return Object.freeze({locate,position,classify,sample});
}
