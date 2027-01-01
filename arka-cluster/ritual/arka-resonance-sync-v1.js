
// arka_resonance_sync_v1 pure logic
function plain(o){if(!o||typeof o!=="object"||Array.isArray(o))throw Error("plain");let p=Object.getPrototypeOf(o);if(p!==Object.prototype&&p!==null)throw Error("plain");for(let k of Object.keys(o)){let d=Object.getOwnPropertyDescriptor(o,k);if(!d||d.get||d.set)throw Error("getter")}return o}
export function createResonance(init=50){if(!Number.isFinite(init)||init<0||init>100)throw Error("init");let s={rate:init,awakened:init>=85,resting:false,tick:0,unlocked:[]};
 function unlock(){let u=[];if(s.rate>=30)u.push("ritual-tier1");if(s.rate>=60)u.push("ritual-tier2");if(s.rate>=85)u.push("ritual-tier3","awakening");s.unlocked=u}
 unlock();
 function apply(e){plain(e);if(!Number.isFinite(e.delta))throw Error("delta");if(s.resting&&e.delta>0)return{ok:false,reason:"resting"};s.rate=Math.max(0,Math.min(100,s.rate+e.delta));s.awakened=s.rate>=85;unlock();return snapshot()}
 function rest(n=1){if(!Number.isSafeInteger(n)||n<0)throw Error("n");s.resting=true;for(let i=0;i<n;i++){s.tick++;s.rate=Math.min(100,s.rate+ (s.rate<50?2:1))}s.resting=false;s.awakened=s.rate>=85;unlock();return snapshot()}
 function snapshot(){return{...s,unlocked:[...s.unlocked],verified:false,applied:false}}
 return{apply,rest,snapshot}}
