import assert from 'node:assert/strict';
import {routeBottleneckAction,MODULE_ID,MODULE_VERSION,BLOCK_META} from '../src/dungeon/astra_bottleneck_action_routing_v1.mjs';
let checks=0;const eq=(a,b)=>{assert.equal(a,b);checks++;};
const action=(id,domain,priority=1)=>({id,domain,priority,optional:true,enabled:true,lastAppliedFrame:null});
const base={frame:100,epoch:1,diagnosis:{epoch:1,lastFrame:99,status:'gpu'},overBudget:true,maxAge:3,cooldown:10,actions:[action('cpu','cpu',9),action('gpu','gpu',1)]};
eq(routeBottleneckAction(base).action,'gpu');
eq(routeBottleneckAction({...base,overBudget:false}).action,null);
eq(routeBottleneckAction({...base,epoch:2}).reason,'stale');
eq(routeBottleneckAction({...base,frame:103}).reason,'stale');
eq(routeBottleneckAction({...base,frame:98}).reason,'stale');
eq(routeBottleneckAction({...base,actions:[{...base.actions[1],optional:false}]}).action,null);
eq(routeBottleneckAction({...base,actions:[{...base.actions[1],lastAppliedFrame:91}]}).action,null);
eq(routeBottleneckAction({...base,actions:[{...base.actions[1],lastAppliedFrame:90}]}).action,'gpu');
eq(routeBottleneckAction({...base,actions:[base.actions[1],base.actions[1]]}).reason,'invalid');
let reads=0;eq(routeBottleneckAction({...base,get diagnosis(){reads++;throw Error('getter')}}).reason,'invalid');eq(reads,0);
eq(routeBottleneckAction(null).reason,'invalid');eq(BLOCK_META.id,MODULE_ID);eq(BLOCK_META.version,MODULE_VERSION);
let seed=123;const rnd=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed;};
for(let i=0;i<10000;i++){
 const status=['cpu','gpu','mixed','unknown','within-budget'][rnd()%5],overBudget=rnd()%3!==0;
 const actions=Array.from({length:8},(_,j)=>({...action('a'+j,rnd()%2?'cpu':'gpu',rnd()%10),optional:rnd()%3!==0,enabled:rnd()%3!==0,lastAppliedFrame:rnd()%101}));
 const input={...base,diagnosis:{...base.diagnosis,status},overBudget,actions};
 const before=JSON.stringify(input);
 const expected=overBudget&&!['unknown','within-budget'].includes(status)?actions.filter(a=>a.optional&&a.enabled&&(status==='mixed'||a.domain===status)&&100-a.lastAppliedFrame>=10).reduce((best,a)=>!best||a.priority>best.priority||a.priority===best.priority&&a.id<best.id?a:best,null):null;
 eq(routeBottleneckAction(input).action,expected?.id??null);eq(JSON.stringify(input),before);
 eq(routeBottleneckAction({...input,actions:[...actions].reverse()}).action,expected?.id??null);
}
console.log('ASTRA bottleneck routing QA '+checks+' PASS');
