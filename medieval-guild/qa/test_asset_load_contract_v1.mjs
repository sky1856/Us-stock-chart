import {createAssetLoadContract,sanitizeOpacity,MODULE_ID,MODULE_VERSION} from '../modules/asset_load_contract_v1.js';
let pass=0,fail=0;const t=(n,c)=>{c?pass++:(fail++,console.log('FAIL',n));};
const plan=(o={})=>({sceneId:'arden_outer',generation:7,nowMs:1000,maxRetries:2,baseDelayMs:500,maxDelayMs:4000,
  assets:[{id:'castle.glb',kind:'required'},{id:'river.glb',kind:'required'},
          {id:'banner.glb',kind:'optional',fallbackId:'banner_flat.png'},{id:'birds.glb',kind:'optional'}],...o});
const rep=(token,assetId,result,o={})=>({token,assetId,result,generation:7,nowMs:2000,...o});
t('meta',MODULE_ID==='asset_load_contract_v1'&&MODULE_VERSION==='1.1.0');
// opacity NaN P0
t('opacity NaN->fallback',sanitizeOpacity(NaN)===1&&sanitizeOpacity(Infinity,0.5)===0.5&&sanitizeOpacity('x')===1);
t('opacity clamp',sanitizeOpacity(2)===1&&sanitizeOpacity(-1)===0&&sanitizeOpacity(0.3)===0.3);
// 정상 로딩 -> ready, 콜라이더 허용
{const m=createAssetLoadContract();const p=m.plan(plan());t('plan ok',p.ok&&p.status==='loading'&&!p.ready&&!p.enableColliders);
 t('plan replay same token',m.plan(plan()).token===p.token);
 t('parallel plan blocked',m.plan(plan({sceneId:'other'})).reason==='PLAN_IN_PROGRESS');
 for(const id of ['castle.glb','river.glb','banner.glb'])m.report(rep(p.token,id,'loaded'));
 const last=m.report(rep(p.token,'birds.glb','loaded'));
 t('all loaded ready',last.status==='ready'&&last.ready&&last.enableColliders&&last.settleCount===1);
 const again=m.report(rep(p.token,'birds.glb','loaded'));
 t('settle exactly once replay',again.replay===true&&again.settleCount===1);}
// required 전부 실패 -> blocked, ready/콜라이더 절대 금지 (보이지 않는 콜라이더 반례)
{const m=createAssetLoadContract();const p=m.plan(plan({maxRetries:0}));
 m.report(rep(p.token,'castle.glb','failed'));
 const r=m.report(rep(p.token,'river.glb','failed'));
 t('required fail blocked',r.status==='blocked'&&!r.ready&&!r.enableColliders&&r.blockedBy.includes('castle.glb'));}
// 재시도 백오프 상한 + 소진 후 blocked
{const m=createAssetLoadContract();const p=m.plan(plan());
 const f1=m.report(rep(p.token,'castle.glb','failed',{nowMs:2000}));
 t('retry1 delay 500',f1.retry.delayMs===500&&f1.retry.retryAtMs===2500&&f1.status==='loading');
 const f2=m.report(rep(p.token,'castle.glb','failed',{nowMs:3000}));
 t('retry2 delay 1000',f2.retry.delayMs===1000);
 const f3=m.report(rep(p.token,'castle.glb','failed',{nowMs:5000}));
 t('retries exhausted blocked',f3.status==='blocked'&&f3.blockedBy.includes('castle.glb'));}
// optional 실패 소진 -> ready_degraded + fallback 지시
{const m=createAssetLoadContract();const p=m.plan(plan({maxRetries:0}));
 m.report(rep(p.token,'castle.glb','loaded'));m.report(rep(p.token,'river.glb','loaded'));
 m.report(rep(p.token,'birds.glb','loaded'));
 const r=m.report(rep(p.token,'banner.glb','failed'));
 t('optional fail degraded ready',r.status==='ready_degraded'&&r.ready&&r.degraded.includes('banner.glb')
   &&r.fallbacks[0].fallbackId==='banner_flat.png');}
// optional degraded 보고 / required degraded는 실패 취급
{const m=createAssetLoadContract();const p=m.plan(plan({maxRetries:0}));
 const r=m.report(rep(p.token,'castle.glb','degraded'));
 t('required degraded = blocked',r.status==='blocked');}
{const m=createAssetLoadContract();const p=m.plan(plan());
 m.report(rep(p.token,'castle.glb','loaded'));m.report(rep(p.token,'river.glb','loaded'));
 m.report(rep(p.token,'birds.glb','loaded'));
 const r=m.report(rep(p.token,'banner.glb','degraded'));
 t('optional degraded ready_degraded',r.status==='ready_degraded');}
// 위조/낡은 세대/미등록/충돌 보고 거부
{const m=createAssetLoadContract();const p=m.plan(plan());
 t('bad token',m.report(rep('forged','castle.glb','loaded')).reason==='TOKEN_MISMATCH');
 t('stale generation',m.report(rep(p.token,'castle.glb','loaded',{generation:6})).reason==='STALE_GENERATION');
 t('unknown asset',m.report(rep(p.token,'ghost.glb','loaded')).reason==='UNKNOWN_ASSET');
 m.report(rep(p.token,'castle.glb','loaded'));
 t('loaded replay',m.report(rep(p.token,'castle.glb','loaded')).replay===true);
 t('result conflict',m.report(rep(p.token,'castle.glb','failed')).reason==='RESULT_CONFLICT');}
// 적대 입력: 중복 id, required 없음, getter, __proto__, NaN
{const m=createAssetLoadContract();
 t('dup asset id',!m.plan(plan({assets:[{id:'a',kind:'required'},{id:'a',kind:'optional'}]})).ok);
 t('no required',!m.plan(plan({assets:[{id:'a',kind:'optional'}]})).ok);
 const evil={};Object.defineProperty(evil,'sceneId',{get(){return 'x';}});
 t('getter rejected',!m.plan(evil).ok);
 t('NaN rejected',!m.plan(plan({nowMs:NaN})).ok);
 t('proto key rejected',!m.plan(JSON.parse('{"__proto__":{}}')).ok);
 t('report no plan',m.report(rep('t','a','loaded')).reason==='NO_PLAN');}
// dispose 후 전부 거부, 새 세대 plan은 settle 뒤 허용
{const m=createAssetLoadContract();const p=m.plan(plan({maxRetries:0}));
 m.report(rep(p.token,'castle.glb','failed'));
 const p2=m.plan(plan({generation:8}));
 t('new generation after settle',p2.ok&&p2.token!==p.token);
 m.dispose();t('disposed',m.snapshot().reason==='DISPOSED');}
// v1.1 반례: 같은 세대 다른 계획, 재시도 시각 전 중복 실패, settle 후 부활, snapshot 무인자
{const m=createAssetLoadContract();const p=m.plan(plan());
 t('snapshot no-arg',m.snapshot().ok===true&&m.snapshot().status==='loading');
 t('same gen different assets conflict',m.plan(plan({assets:[{id:'only.glb',kind:'required'}]})).reason==='PLAN_CONFLICT');
 t('same gen different retries conflict',m.plan(plan({maxRetries:5})).reason==='PLAN_CONFLICT');
 const f1=m.report(rep(p.token,'castle.glb','failed',{nowMs:2000}));
 const dup=m.report(rep(p.token,'castle.glb','failed',{nowMs:2100}));
 t('retry not due rejected',dup.ok===false&&dup.reason==='RETRY_NOT_DUE'&&dup.retry.retryAtMs===2500);
 const f2=m.report(rep(p.token,'castle.glb','failed',{nowMs:2500}));
 t('retry at due counts once',f2.ok&&f2.retry.attempt===2&&f2.retry.delayMs===1000);}
{const m=createAssetLoadContract();const p=m.plan(plan({maxRetries:0}));
 m.report(rep(p.token,'castle.glb','failed'));
 t('settled same plan replay',m.plan(plan({maxRetries:0})).replay===true);
 t('settled same gen diff plan stale',m.plan(plan({maxRetries:1})).reason==='STALE_GENERATION');
 t('settled older gen stale',m.plan(plan({generation:6,maxRetries:0})).reason==='STALE_GENERATION');
 t('settled newer gen ok',m.plan(plan({generation:8})).ok===true);}
console.log(`QA ${pass}/${pass+fail}`);
process.exit(fail?1:0);
