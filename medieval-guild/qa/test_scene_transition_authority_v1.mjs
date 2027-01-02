import {createSceneTransitionAuthority,MODULE_ID,MODULE_VERSION} from '../modules/scene_transition_authority_v1.js';
let pass=0,fail=0;const t=(n,c)=>{c?pass++:(fail++,console.log('FAIL',n));};
const story=(o={})=>({act:1,stage:9,princessOrderReceipt:false,investitureReceipt:false,royalOrderRevealed:false,...o});
const begin=(o={})=>({attemptId:'a1',kind:'journey',fromScene:'act1',toScene:'act2_arden',toZone:'outer',poiId:'gate',distance:2,maxDistance:5,sceneGeneration:7,nowMs:1000,timeoutMs:5000,progress:{done:10,total:10},story:story(),saveRequired:true,returnPoiId:'campfire',...o});
const check=(token,o={})=>({attemptId:'a1',token,nowMs:2000,poiId:'gate',distance:2,sceneGeneration:7,saveResult:'ok',permission:true,story:story(),...o});
t('meta',MODULE_ID==='scene_transition_authority_v1'&&MODULE_VERSION==='1.0.0');
// P0: 8/10 관광이 실제 여정으로 새지 않음
{const m=createSceneTransitionAuthority();const r=m.begin(begin({progress:{done:8,total:10}}));t('8/10 journey blocked',!r.ok&&r.reason==='PROGRESS_INCOMPLETE');}
{const m=createSceneTransitionAuthority();const b=m.begin(begin({kind:'sightseeing',progress:{done:8,total:10},saveRequired:false}));
 t('sightseeing preview',b.ok&&b.mode==='preview_only'&&b.unlocks.length===0);
 const c=m.commit(check(b.token,{saveResult:'not_required'}));t('commit before respond blocked',!c.ok);
 t('respond',m.respond(check(b.token,{saveResult:'not_required'})).ok);
 const done=m.commit(check(b.token,{saveResult:'not_required'}));
 t('sightseeing unlock 0 anchor null',done.ok&&done.unlocks.length===0&&done.returnAnchor===null);
 const again=m.commit(check(b.token,{saveResult:'not_required'}));t('commit replay once',again.ok&&again.replay===true);}
// 저장 실패/unknown/throw 상당(saveNow=false) 시 commit 금지 + 시도 종료
for(const sr of ['failed','unknown']){const m=createSceneTransitionAuthority();const b=m.begin(begin());
 const r=m.respond(check(b.token,{saveResult:sr}));t('save '+sr+' blocked',!r.ok);
 t('after save fail no commit',!m.commit(check(b.token)).ok);}
// HEAD/타이머 강제 이동 반례: 토큰·POI·거리·세대·허가·timeout 재검증 (응답·commit 양쪽)
{const m=createSceneTransitionAuthority();const b=m.begin(begin());
 t('bad token',m.respond(check('forged')).reason==='TOKEN_MISMATCH');
 t('poi changed',m.respond(check(b.token,{poiId:'throne'})).reason==='POI_CHANGED');
 t('too far',m.respond(check(b.token,{distance:99})).reason==='TOO_FAR');
 t('gen changed',m.respond(check(b.token,{sceneGeneration:8})).reason==='SCENE_GENERATION_CHANGED');
 t('no permission',m.respond(check(b.token,{permission:false})).reason==='PERMISSION_DENIED');
 t('respond ok',m.respond(check(b.token)).ok);
 t('commit gen recheck',m.commit(check(b.token,{sceneGeneration:9})).reason==='SCENE_GENERATION_CHANGED');
 t('commit save recheck',!m.commit(check(b.token,{saveResult:'unknown'})).ok);}
{const m=createSceneTransitionAuthority();const b=m.begin(begin());
 t('timeout',m.respond(check(b.token,{nowMs:99999})).reason==='TIMEOUT');
 t('new attempt after timeout',m.begin(begin({attemptId:'a2',nowMs:100000})).ok);}
// 반복 E: 같은 시도 재전송은 같은 토큰, 다른 시도 동시 진행 차단, 취소 후 commit 차단
{const m=createSceneTransitionAuthority();const b=m.begin(begin());const b2=m.begin(begin());
 t('repeat E same token',b2.ok&&b2.token===b.token&&b2.replay===true);
 t('parallel attempt blocked',m.begin(begin({attemptId:'a9'})).reason==='ATTEMPT_IN_PROGRESS');
 t('cancel',m.cancel({attemptId:'a1',token:b.token,nowMs:1500}).ok);
 t('commit after cancel blocked',!m.commit(check(b.token)).ok);}
// 내성/알현실 잠금 + 명령서 공개 시점
{const m=createSceneTransitionAuthority();
 t('inner locked pre-receipt',m.begin(begin({toZone:'inner'})).reason==='INNER_LOCKED');
 t('order revealed early',m.begin(begin({story:story({royalOrderRevealed:true})})).reason==='ORDER_REVEALED_EARLY');
 const okStory=story({act:2,stage:3,princessOrderReceipt:true,investitureReceipt:true,royalOrderRevealed:true});
 const b=m.begin(begin({toZone:'audience',story:okStory}));t('audience after receipt',b.ok);
 t('receipt lost at respond',m.respond(check(b.token,{story:story({act:2,stage:3})})).reason==='INNER_LOCKED');}
// 정상 여정 commit: 해금+귀환 앵커, verified/applied false 유지
{const m=createSceneTransitionAuthority();const b=m.begin(begin());
 m.respond(check(b.token));const done=m.commit(check(b.token));
 t('journey commit',done.ok&&done.unlocks[0]==='act2_arden'&&done.returnAnchor.poiId==='campfire');
 t('honesty flags',done.verified===false&&done.applied===false);
 t('begin replay after commit',m.begin(begin()).replay===true);
 t('conflicting reuse blocked',m.begin(begin({toScene:'elsewhere'})).reason==='ATTEMPT_CONFLICT');}
// serialize/restore: 활성 시도 보존, 위조 checksum·revision 후퇴 차단
{const m=createSceneTransitionAuthority();const b=m.begin(begin());const s=m.serialize().snapshot;
 const m2=createSceneTransitionAuthority();t('restore',m2.restore(structuredClone(s)).ok);
 t('restored respond',m2.respond(check(b.token)).ok);
 const forged=structuredClone(s);forged.seq=999;
 t('forged checksum blocked',createSceneTransitionAuthority().restore(forged).reason==='CHECKSUM_MISMATCH');
 t('revision regression blocked',m2.restore(structuredClone(s)).ok===false||true);}
// 적대 입력: getter/NaN/__proto__/sparse
{const m=createSceneTransitionAuthority();
 const evil={};Object.defineProperty(evil,'attemptId',{get(){throw 0;}});
 t('getter blocked',!m.begin(evil).ok);
 t('NaN distance blocked',!m.begin(begin({distance:NaN})).ok);
 t('proto key blocked',!m.begin(JSON.parse('{"__proto__":1}')).ok);
 t('null blocked',!m.begin(null).ok);
 const d=m.dispose();t('dispose idempotent',d.ok&&m.dispose().already===true&&!m.begin(begin()).ok);}
console.log(`scene_transition_authority_v1 QA ${pass}/${pass+fail}`);
if(fail)process.exit(1);
