import { evaluateSceneAssetAdmission } from '../modules/scene_asset_admission_v1.js';
let pass=0,fail=0; const check=(n,c)=>{if(c)pass++;else{fail++;console.log('FAIL',n)}};
const CAT='a1b2c3d4', PLAN='b2c3d4e5';
const bind=()=>({sceneId:'arden-village',sceneToken:'tok-scene-1',planId:'plan-1',planDigest:PLAN,attemptId:'attempt-1',catalogDigest:CAT,generation:3});
function base(){return{...bind(),loadReceiptId:'receipt-1',
 caution:{...bind(),digest:'11111111',placeIds:['oak-table','iron-lantern','mossy-log'],quarantinedIds:['caution-statue'],blockedIds:['broken-mesh']},
 placement:{...bind(),digest:'22222222',placedIds:['oak-table','iron-lantern'],violationCount:0},
 load:{...bind(),digest:'33333333',phase:'ready',requiredIds:['oak-table'],optionalIds:['iron-lantern'],requiredLoadedIds:['oak-table'],optionalLoadedIds:['iron-lantern'],fallbackIds:[],receiptId:'receipt-1'}}}
const mut=fn=>{const b=base();fn(b);return evaluateSceneAssetAdmission(b)};
const r=evaluateSceneAssetAdmission(base());
check('ready admits',r.ok&&r.admit&&r.ready&&r.preflight&&r.verified===false&&r.applied===false);
check('admitted sorted',JSON.stringify(r.admittedIds)==='["iron-lantern","oak-table"]');
check('summary',r.summary.requiredLoaded===1&&r.summary.placed===2);
const sh=base();sh.placement.placedIds.reverse();sh.caution.placeIds.reverse();
check('digest order-independent',evaluateSceneAssetAdmission(sh).digest===r.digest);
// DOT counterexample: top sceneId only a->b, reports unchanged
check('top scene swap rejected',!mut(b=>b.sceneId='other-scene').admit);
for(const st of ['caution','placement','load']) for(const k of ['sceneId','sceneToken','planId','planDigest','attemptId','catalogDigest','generation']){
  check(`${st} ${k} mismatch`,!mut(b=>{b[st][k]=k==='generation'?2:(k.endsWith('Digest')?'ffffffff':'other-'+k)}).admit);
}
check('top token swap',!mut(b=>b.sceneToken='tok-2').admit);
check('top plan swap',!mut(b=>b.planId='plan-2').admit);
check('top attempt swap',!mut(b=>b.attemptId='attempt-2').admit);
// plan vs ready separation
check('plan is preflight only',(()=>{const x=mut(b=>{b.load.phase='plan';b.load.receiptId=null;b.loadReceiptId=null;b.load.requiredLoadedIds=[];b.load.optionalLoadedIds=[]});return x.ok&&x.preflight&&!x.admit&&!x.ready&&x.admittedIds.length===0})());
check('plan with receipt rejected',!mut(b=>{b.load.phase='plan'}).admit);
check('plan with readback rejected',!mut(b=>{b.load.phase='plan';b.load.receiptId=null;b.loadReceiptId=null}).admit);
check('ready receipt mismatch',!mut(b=>b.loadReceiptId='receipt-2').admit);
check('ready receipt null top',!mut(b=>b.loadReceiptId=null).admit);
check('required not loaded',!mut(b=>b.load.requiredLoadedIds=[]).admit);
check('loaded not in plan',!mut(b=>b.load.requiredLoadedIds=['oak-table','mossy-log']).admit);
check('ready missing optional',!mut(b=>b.load.optionalLoadedIds=[]).admit);
check('degraded with fallback admits',mut(b=>{b.load.phase='ready_degraded';b.load.optionalLoadedIds=[];b.load.fallbackIds=['iron-lantern']}).admit);
check('degraded without fallback',!mut(b=>{b.load.phase='ready_degraded';b.load.optionalLoadedIds=[]}).admit);
check('degraded no missing',!mut(b=>{b.load.phase='ready_degraded';b.load.fallbackIds=[]}).admit);
check('fallback also loaded',!mut(b=>{b.load.phase='ready_degraded';b.load.fallbackIds=['iron-lantern']}).admit);
check('blocked phase',!mut(b=>b.load.phase='blocked').admit);
check('bad phase',!mut(b=>b.load.phase='done').admit);
// quarantine / plan accounting (kept)
check('quarantined placed',!mut(b=>{b.placement.placedIds.push('caution-statue');b.load.optionalIds.push('caution-statue');b.load.optionalLoadedIds.push('caution-statue')}).admit);
check('placed not approved',!mut(b=>{b.placement.placedIds.push('unknown-prop');b.load.optionalIds.push('unknown-prop');b.load.optionalLoadedIds.push('unknown-prop')}).admit);
check('placed not in load plan',!mut(b=>{b.load.optionalIds=[];b.load.optionalLoadedIds=[]}).admit);
check('violations',!mut(b=>b.placement.violationCount=1).admit);
// hostile arrays: getter not invoked, sparse, extra, iterator, symbol, non-enumerable
let gc=0; const h=base(); const arr=['oak-table'];
Object.defineProperty(arr,'0',{enumerable:true,get(){gc++;return 'oak-table'}}); h.load.requiredIds=arr;
check('array index getter rejected not invoked',!evaluateSceneAssetAdmission(h).admit&&gc===0);
check('sparse array',!mut(b=>{b.load.requiredIds=['oak-table',,'x']}).admit);
check('array extra key',!mut(b=>{b.load.requiredIds.extra='x'}).admit);
check('array symbol key',!mut(b=>{b.load.requiredIds[Symbol('s')]='x'}).admit);
let iter=0; check('custom iterator rejected not invoked',(()=>{const b=base();Object.defineProperty(b.load.requiredIds,Symbol.iterator,{value(){iter++;return[][Symbol.iterator]()}});return !evaluateSceneAssetAdmission(b).admit&&iter===0})());
check('non-enumerable element',!mut(b=>Object.defineProperty(b.load.requiredIds,'0',{enumerable:false})).admit);
check('array subclass proto',!mut(b=>{class A extends Array{};b.load.requiredIds=A.from(['oak-table'])}).admit);
check('revoked proxy array',(()=>{const b=base();const{proxy,revoke}=Proxy.revocable(['oak-table'],{});revoke();b.load.requiredIds=proxy;return !evaluateSceneAssetAdmission(b).admit})());
check('proxy accessor descriptor',!mut(b=>{b.load.requiredIds=new Proxy(['oak-table'],{getOwnPropertyDescriptor:(t,k)=>k==='0'?{enumerable:true,configurable:true,get(){gc++;return 'oak-table'}}:Reflect.getOwnPropertyDescriptor(t,k)})}).admit&&gc===0);
// hostile objects exact fields
check('missing stage field',!mut(b=>delete b.load.attemptId).admit);
check('extra stage field',!mut(b=>b.load.verified=true).admit);
check('missing top field',!mut(b=>delete b.sceneToken).admit);
let og=0; const oh=base(); Object.defineProperty(oh,'caution',{enumerable:true,get(){og++;return base().caution}});
check('object getter not invoked',!evaluateSceneAssetAdmission(oh).admit&&og===0);
check('null',!evaluateSceneAssetAdmission(null).admit);
check('duplicate id',!mut(b=>b.placement.placedIds.push('oak-table')).admit);
check('over cap',!mut(b=>b.caution.placeIds=Array.from({length:1025},(_,i)=>'a'+i)).admit);
console.log(`QA ${pass}/${pass+fail}`); if(fail)process.exit(1);
