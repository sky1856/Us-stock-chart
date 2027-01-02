/**
 * DarkEngine articulated walker. Y up, +Z forward. Metres, seconds, radians.
 * The planner owns a straight track. The host owns yaw, rendering and terrain.
 */
export const MODULE_VERSION = '1.0.0';
export const WALKER = Object.freeze({
  thigh:2.46, shin:2.57, hip:5.07, stance:.89, ankle:.56,
  heel:.58, toe:.87, stride:2.2, rise:.32, lift:.87, stepSeconds:1.04,
  plateBack:.56, minGap:.16, minTrim:.35, maxTrim:.85,
  minKnee:.14, maxKnee:1.73, hz:120
});
const C=WALKER, tick=1/C.hz, {sin,cos,hypot,atan2,acos}=Math;
const mix=(a,b,t)=>a+(b-a)*t;
const clamp=(n,a,b)=>Math.min(b,Math.max(a,n));
function smooth(x){ x=clamp(x,0,1);return x*x*(3-2*x); }
function check(condition,reason){if(!condition)throw new RangeError('Walker: '+reason);}
const flat=()=>0;
export function trackHeight(kind){
  if(kind==='flat')return flat;
  if(kind==='ramp')return (x,z)=>.135*z;
  if(kind==='stairs')return (x,z)=>C.rise*Math.floor(z/C.stride+.5);
  throw new RangeError('Walker: unknown track');
}
function height(fn,x,z) {
  const h=fn(x,z);
  check(Number.isFinite(h)&&Math.abs(h)<=1e7,'invalid terrain height');
  return h;
}

// A rigid sole must fit an entire landing patch, including the overhanging toe.
function soleHeight(fn,x,z,pitch) {
  let y=-Infinity,lo=Infinity;
  for(let k=0;k<=8;k++){
    const offset=mix(-C.heel,C.toe,k/8);
    const h=height(fn,x,z+offset*cos(pitch))-offset*sin(pitch);
    y=Math.max(y,h);lo=Math.min(lo,h);
  }
  return {y,spread:y-lo};
}
function foothold(fn,x,z){
  const pitch=Math.atan((height(fn,x,z+C.toe)-height(fn,x,z-C.heel))/(C.heel+C.toe));
  check(Math.abs(pitch)<=.27,'slope limit');
  const patch=soleHeight(fn,x,z,pitch);
  check(patch.spread<=.035,'uneven landing');
  return Object.freeze({x,y:patch.y,z,pitch});
}
function swingFoot(a,b,u){
  if(u<=.08)return a;
  if(u>=.92)return b;
  const travel=smooth((u-.28)/.44);
  const lift=smooth((u-.08)/.27)*smooth((.92-u)/.27);
  return {x:a.x,y:mix(a.y,b.y,travel)+C.lift*lift,
    z:mix(a.z,b.z,travel),pitch:mix(a.pitch,b.pitch,travel)};
}

// The two main greaves withdraw along their own rails. Separating plane passes
// through the knee and is perpendicular to the angular bisector of the links.
// The conservative support function uses the maximum rear extent of either shell.
export function plateClearance(bend) {
  check(Number.isFinite(bend)&&bend>=0&&bend<=C.maxKnee,'knee limit');
  const c=cos(bend*.5),s=sin(bend*.5);
  const trim=Math.max(C.minTrim,(C.minGap*.5+C.plateBack*s)/c);
  check(trim<=C.maxTrim,'plate travel exhausted');
  return Object.freeze({trim,gap:2*(trim*c-C.plateBack*s)});
}
function offset(p,roll,angle,length){
  const h=length*cos(angle);
  return [p[0]+h*sin(roll),p[1]-h*cos(roll),p[2]+length*sin(angle)];
}
function leg(hip,foot,planted,solver){
  const ankle=[foot.x,foot.y+C.ankle*cos(foot.pitch),foot.z-C.ankle*sin(foot.pitch)];
  const x=ankle[0]-hip[0],y=ankle[1]-hip[1],z=ankle[2]-hip[2];
  const roll=atan2(x,-y), planar=hypot(x,y),r=hypot(planar,z);
  const a=C.thigh,b=C.shin;
  const raw=(r*r-a*a-b*b)/(2*a*b);
  check(raw<=cos(C.minKnee)&&raw>=cos(C.maxKnee),'unreachable contact');
  const bend=acos(raw);
  // The machine has one forward hinge following a lateral gimbal. An existing
  // host two-bone solver may supply this same hinge angle, without owning gait.
  let upper;
  if(solver){
    const result=solver([...hip],[...ankle],a,b,[0,0,1]);
    check(result&&!result.clamped&&Array.isArray(result.knee)&&result.knee.every(Number.isFinite),'host IK');
    const k=result.knee;
    upper=atan2(k[2]-hip[2],(k[0]-hip[0])*sin(roll)-(k[1]-hip[1])*cos(roll));
  }else{
    upper=atan2(z,planar)+atan2(b*sin(bend),a+b*cos(bend));
  }
  const lower=upper-bend;
  check(Math.abs(roll)<=.29&&upper>=-.65&&upper<=1.52&&Math.abs(lower-foot.pitch)<=1.38,'joint travel');
  const knee=offset(hip,roll,upper,a),end=offset(knee,roll,lower,b);
  const error=hypot(...end.map((v,i)=>v-ankle[i]));
  check(error<1e-6,'hinge alignment');
  const armor=plateClearance(bend);
  return Object.freeze({hip:Object.freeze(hip),knee:Object.freeze(knee),ankle:Object.freeze(ankle),
    foot:Object.freeze(foot),planted,roll,upper,lower,bend,armor,error});
}
function pose(feet,step,u,solver){
  // Use the same canonical double-support pose on landing and on reload.
  if(step&&u>=1){
    const parked=feet.slice();
    parked[step.side]=step.to;
    return pose(parked,null,0,solver);
  }
  const v=step?u:0;
  const f=feet.slice();
  const side=step?.side;
  const mid=(feet[0].z+feet[1].z)*.5;
  let z=mid,base=(feet[0].y+feet[1].y)*.5,weight=0;
  if(step){
    f[side]=swingFoot(feet[side],step.to,v);
    const move=step.start?smooth(v)*.62+v*.38:v;
    z+=.5*(step.to.z-feet[side].z)*move;
    base+=.5*(step.to.y-feet[side].y)*smooth(v);
    weight=(side===0?1:-1)*sin(Math.PI*v);
  }
  const x=.44*weight, y=base+C.hip+.105*weight*weight;
  const legs=f.map((foot,i)=>leg([x+(i?1:-1)*C.stance,y,z],foot,
    !step||side!==i||v<=.08||v>=.92,solver));
  const stride=(legs[0].foot.z-legs[1].foot.z)/(2*C.stride);
  return Object.freeze({x,y,z,phase:v,weight,stride,
    legs:Object.freeze(legs),gap:Math.min(...legs.map(l=>l.armor.gap)),
    support:legs[0].planted?(legs[1].planted?'both':'left'):'right'});
}

/** Resolve a v1 stellar rig snapshot without importing any world or save file. */
export function driveRatio(rig){
  if(!rig || rig.ready!==true || !rig.pilot || !rig.partner || rig.pilot===rig.partner ||
    !Number.isFinite(rig.base) || rig.base<=0 || !Number.isFinite(rig.power) ||
    rig.power<=0 || rig.power>rig.base || !Number.isFinite(rig.hull) || rig.hull<=0 || rig.hull>100 ||
    !Number.isFinite(rig.sync)||rig.sync<=0||rig.sync>100)return 0;
  return Math.min(rig.power/rig.base,rig.hull*rig.sync/10000);
}

export function createWalker({heightAt=flat,solveTwoBoneIK=null,rig=undefined,speed=1}={}){
  check(typeof heightAt==='function'&&(!solveTwoBoneIK||typeof solveTwoBoneIK==='function'),'callbacks');
  check(Number.isFinite(speed)&&speed>=.2&&speed<=2,'speed');
  let power=rig===undefined?1:driveRatio(rig);
  let feet=[foothold(heightAt,-C.stance,0),foothold(heightAt,C.stance,0)];
  let current=pose(feet,null,0,solveTwoBoneIK);
  let request='hold',step=null,next=0,progress=0,accum=0,stopped=false,fault=null;
  let steps=0,elapsed=0,peakError=0,minGap=current.gap;
  const air=[false,false];
  function validate(candidate){
    for(const l of candidate.legs){
      const foot=l.foot;
      const floor=soleHeight(heightAt,foot.x,foot.z,foot.pitch).y;
      check(foot.y>=floor-1e-7,'terrain obstruction');
      if(l.planted)check(Math.abs(foot.y-floor)<1e-6,'support moved');
    }
    return candidate;
  }
  function begin(){
    if(step||request==='hold'||fault)return;
    const close=request==='stand'||!power;
    const aligned=Math.abs(feet[0].z-feet[1].z)<1e-6;
    if(close&&aligned){request='hold';return;}
    const side=next, other=feet[1-side];
    const to=foothold(heightAt,feet[side].x,other.z+(close?0:C.stride));
    check(Math.abs(to.y-other.y)<=.45,'step height');
    const planned={side,to,start:aligned||close,
      rate:speed*(.45+.55*Math.sqrt(power))/C.stepSeconds};
    // Reject impossible landings while both feet are planted.
    for(let i=0;i<=32;i++)validate(pose(feet,planned,i/32,solveTwoBoneIK));
    step=planned; progress=0;
  }
  function advance(){
    begin();
    if(!step)return;
    const t=Math.min(1,progress+step.rate*tick);
    const candidate=validate(pose(feet,step,t,solveTwoBoneIK));
    current=candidate;progress=t;elapsed+=tick;
    minGap=Math.min(minGap,current.gap);
    for(let i=0;i<2;i++){
      const l=candidate.legs[i];
      peakError=Math.max(peakError,l.error);
      if(!l.planted)air[i]=true;
      else if(air[i]){air[i]=false;steps++;}
    }
    if(t>=1){
      feet[step.side]=step.to;next=1-step.side;
      step=null;progress=0;
      if(request==='single'||(request==='stand'&&Math.abs(feet[0].z-feet[1].z)<1e-6))request='hold';
    }
  }
  function command(name){
    if(stopped||fault)return false;
    check(['walk','stand','single'].includes(name),'command');
    if(!power&&name!=='stand')return false;
    request=name;
    return true;
  }
  function update(dt){
    if(stopped||fault)return current;
    check(Number.isFinite(dt)&&dt>=0&&dt<=.5,'dt must be 0..0.5 s');
    accum+=dt;
    try{
      while(accum>=tick-1e-12){
        accum=Math.max(0,accum-tick);advance();
      }
    }catch(error){
      fault=String(error.message||error);request='hold';accum=0;
    }
    return current;
  }
  // Save track coordinates and the committed stride, never bone matrices or
  // a replacement power supply. On load the host's terrain and crew prevail.
  function save(){
    check(!stopped&&!fault,'inactive drive');
    return Object.freeze({version:1,request,next,progress,accum,steps,elapsed,peakError,minGap,power,speed,
      feet:Object.freeze([...feet]),phase:current.phase,
      step:step?Object.freeze({...step}):null});
  }
  function restore(data){
    check(!stopped&&data?.version===1&&power===data.power,'incompatible drive');
    const finite=(v,min,max)=>Number.isFinite(v)&&v>=min&&v<=max;
    check(['hold','walk','single','stand'].includes(data.request)&&
      (power||['hold','stand'].includes(data.request))&&
      (data.next===0||data.next===1)&&Number.isSafeInteger(data.steps)&&data.steps>=0&&
      finite(data.speed,.2,2)&&finite(data.progress,0,1)&&finite(data.accum,0,tick)&&
      finite(data.elapsed,0,1e10)&&finite(data.minGap,C.minGap-1e-8,5)&&finite(data.peakError,0,1e-6),
      'invalid snapshot');
    function rebuild(footholdData,index){
      check(footholdData&&finite(footholdData.z,0,1e7)&&
        Math.abs(footholdData.z/C.stride-Math.round(footholdData.z/C.stride))<1e-6,'foot coordinate');
      const f=foothold(heightAt,(index?1:-1)*C.stance,footholdData.z);
      check(['x','y','pitch'].every(k=>footholdData[k]===f[k]),'terrain changed');
      return f;
    }
    check(Array.isArray(data.feet)&&data.feet.length===2,'feet');
    const start=[rebuild(data.feet[0],0),rebuild(data.feet[1],1)];
    const lead=start[1-data.next].z,delta=lead-start[data.next].z;
    const aligned=Math.abs(delta)<1e-6;
    check(aligned||Math.abs(delta-C.stride)<1e-6,'stride mismatch');
    let active=null;
    if(data.step!==null){
      const item=data.step;
      check(item?.side===data.next&&finite(item.rate,.08,2)&&data.request!=='hold'&&
        data.progress>0&&data.progress<1&&data.phase===data.progress,'active stride');
      const to=rebuild(item.to,data.next);
      const closing=Math.abs(to.z-lead)<1e-6;
      check((closing?!aligned:Math.abs(to.z-lead-C.stride)<1e-6)&&
        Math.abs(to.y-start[1-data.next].y)<=.45&&item.start===(closing||aligned),'target');
      active={side:data.next,rate:item.rate,start:item.start,to};
      for(let i=0;i<=32;i++)validate(pose(start,active,i/32,solveTwoBoneIK));
    }else check(data.progress===0&&data.phase===0,'rest phase');
    const nextPose=validate(pose(start,active,data.progress,solveTwoBoneIK));
    // Install only after all future samples, contacts and limits pass.
    current=nextPose;
    feet=start;step=active;progress=data.progress;accum=data.accum;next=data.next;
    request=data.request;speed=data.speed;steps=data.steps;elapsed=data.elapsed;
    peakError=data.peakError;minGap=data.minGap;fault=null;
    for(let i=0;i<2;i++)air[i]=!current.legs[i].planted;
    return current;
  }
  return Object.freeze({
    update,command,save,restore,
    setSpeed(value){
      if(stopped)return false;
      check(Number.isFinite(value)&&value>=.2&&value<=2,'speed');
      speed=value;return true;
    },
    setRig(value){
      if(stopped)return false;
      power=driveRatio(value);
      // Complete an in-flight step at its committed cadence, then park.
      if(!power)request='stand';
      return power>0;
    },
    dispose(){if(stopped)return false;stopped=true;request='hold';step=null;return true;},
    get pose(){return current;},
    get status(){return Object.freeze({power,steps,elapsed,peakError,minGap,fault,disposed:stopped,
      mode:stopped?'disposed':fault?'fault':request==='stand'?'braking':
        step||request!=='hold'?'walking':power?'idle':'offline'});}
  });
}
