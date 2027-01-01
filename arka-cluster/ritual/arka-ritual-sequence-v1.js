
// arka_ritual_sequence_v1 pure logic, no render
export const RITUALS=[
 ["machine1","황혼의 서곡",30,40,50,20,10,1],["machine1","성관의 공명",40,60,60,35,18,3],["machine1","침묵의 장막",50,80,70,55,28,6],
 ["machine2","월광의 도약",20,30,40,15,8,1],["machine2","은하의 잔상",30,50,50,28,14,2],["machine2","빙청의 베일",40,70,60,45,22,4],
 ["machine3","수직의 성광",35,45,55,22,12,1],["machine3","성전의 울림",45,65,65,38,20,3],["machine3","진홍의 장막",55,85,75,58,30,5],
 ["machine4","황동의 회랑",25,35,45,18,9,1],["machine4","성좌의 보정",35,55,55,30,16,2],["machine4","구리빛 육각 장막",45,75,65,48,24,4],
 ["machine5","심연의 공명곡",40,50,80,25,6,1],["machine5","잊힌 서고의 해독",50,70,90,40,10,3],["machine5","보라빛 정적",60,90,100,60,14,6]
].map((a,i)=>Object.freeze({id:`ritual-${i+1}`,machine:a[0],name:a[1],windup:a[2],active:a[3],recovery:a[4],energy:a[5],heat:a[6],haloStage:a[7],cooldown:a[4]*2}));
function plain(o){if(!o||typeof o!=="object"||Array.isArray(o))throw Error("plain");let p=Object.getPrototypeOf(o);if(p!==Object.prototype&&p!==null)throw Error("plain");for(let k of Object.keys(o)){let d=Object.getOwnPropertyDescriptor(o,k);if(!d||d.get||d.set)throw Error("getter");if(k==="__proto__")throw Error("proto")}return o}
export function createRitual(defs=RITUALS){let by=new Map(defs.map(d=>[d.id,d]));let s={tick:0,energy:100,heat:0,state:"idle",current:null,phaseTick:0,cooldowns:{},seq:0,events:[]};
 function start(id,req){plain(req);if(s.state!=="idle")return{ok:false,reason:"busy"};let d=by.get(id);if(!d)throw Error("unknown");if((s.cooldowns[id]||0)>s.tick)return{ok:false,reason:"cooldown"};if(s.energy<d.energy)return{ok:false,reason:"energy"};if(s.heat+d.heat>100)return{ok:false,reason:"heat"};s.energy-=d.energy;s.heat+=d.heat;s.state="windup";s.current=id;s.phaseTick=0;s.seq++;s.events.push({seq:s.seq,tick:s.tick,type:"windup",id,haloStage:0});return{ok:true,seq:s.seq}}
 function advance(n=1){if(!Number.isSafeInteger(n)||n<0)throw Error("n");for(let i=0;i<n;i++){s.tick++;s.heat=Math.max(0,s.heat-1);if(s.state==="idle"){s.energy=Math.min(100,s.energy+1);continue}let d=by.get(s.current);s.phaseTick++;let dur=s.state==="windup"?d.windup:s.state==="active"?d.active:d.recovery;if(s.phaseTick>=dur){s.phaseTick=0;if(s.state==="windup"){s.state="active";s.events.push({seq:++s.seq,tick:s.tick,type:"active",id:d.id,haloStage:d.haloStage})}else if(s.state==="active"){s.state="recovery";s.events.push({seq:++s.seq,tick:s.tick,type:"recovery",id:d.id,haloStage:Math.max(0,d.haloStage-1)})}else{s.state="idle";s.cooldowns[d.id]=s.tick+d.cooldown;s.events.push({seq:++s.seq,tick:s.tick,type:"done",id:d.id,haloStage:0});s.current=null}}}return snapshot()}
 function snapshot(){return JSON.parse(JSON.stringify({...s,verified:false,applied:false}))}
 return{start,advance,snapshot,list:()=>RITUALS.map(d=>({...d}))}}
