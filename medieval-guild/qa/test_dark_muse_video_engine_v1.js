import assert from 'node:assert';
import {planCutscene,planDelivery,buildRenderPrompt,planSubtitleTrack,planAudioMix,planPlayback,validateDeliveryReceipt,estimateMobileBudget,planEncodeLadder,planHostElement,planCutsceneQueue,listTemplates,evaluateReleaseGate,planAccessibility,planErrorRecovery,planTelemetry,checkHostCompat,planShotList,planColorGrade,planLoudness,planPoster,planLocalization,evaluateModuleCoverage,planRenderJob,planFrameCheck,planSubtitleLayout,planAudioTimeline,validateAssetManifest,planPreload,planFallback,planIntegrationChecklist,planCachePolicy,planSecurityPolicy,planVersionMigration,evaluateHostContracts,planActualRenderContract,validateRenderEvidence,planDevicePlaybackContract,validateDevicePlaybackEvidence,planHostWiringContract,validateHostWiringEvidence,HOST_CONTRACTS,MODULE_COVERAGE,RELEASE_GATES,QUEUE_ORDER,ENCODE_TIERS,MAX_FADE_MS,PLAYBACK_CONTRACT,MODULE_VERSION,SUBTITLE_FONT,VIDEO_TEMPLATES,MEDIEVAL_ENVIRONMENT,RENDER_QA,APPROVED_MASTERS,VERSION_MIGRATION_MATRIX,BLOCK_META,lookupCanonicalMasterAsset,isStrictPositiveDurationSec,CANONICAL_MASTER_ASSETS,CANONICAL_CODEC_CONTAINERS} from '../modules/dark_muse_video_engine_v1.js';
let n=0; const t=(c,m)=>{assert(c,m);n++;};
const bad=(input,m)=>t(planCutscene(input).ok===false,m);
t(MODULE_VERSION==='4.7.0','version');
t(listTemplates().length===3,'templates');
const f=planCutscene({templateId:'father_flashback'});
t(f.ok&&f.aspect==='21:9'&&f.fx.darkAura===true&&f.sfx.includes('door creak'),'father');
const g=planCutscene({templateId:'goddess_descent'});
t(g.ok&&g.fx.halo===true&&g.dialogue[0].text.includes('lantern'),'goddess line');
t(g.subtitles[0].text.includes('등불'),'ko subtitle');
t(g.music.style.includes('harp'),'music');
bad({templateId:'nope'},'unknown fail');
bad(null,'null fail');
const evil={}; Object.defineProperty(evil,'templateId',{get(){throw new Error('x');}});
bad(evil,'getter blocked');
bad({templateId:'goddess_descent',halo:'yes'},'fx type');
t(g.verified===false&&g.applied===false,'not verified');
// 닷 반례: 상속 키가 템플릿으로 해석되면 안 됨 (throw 없이 fail)
for(const id of ['constructor','__proto__','toString','hasOwnProperty','prototype']) bad({templateId:id},'inherited id '+id);
t(Object.getPrototypeOf(VIDEO_TEMPLATES)===null&&VIDEO_TEMPLATES.constructor===undefined,'null-proto registry');
// 닷 반례: {toString:'x'} 및 비문자열 templateId 강제 변환 금지
bad({toString:'x'},'toString-only input');
bad({templateId:{toString:'x'}},'templateId object toString data');
bad({templateId:{toString:()=>'goddess_descent'}},'templateId coercion');
bad({templateId:Symbol('goddess_descent')},'templateId symbol');
// 닷 반례: throwing Proxy는 throw가 아니라 fail-closed
bad(new Proxy({templateId:'goddess_descent'},{getOwnPropertyDescriptor(){throw new Error('trap');}}),'descriptor trap throw');
bad(new Proxy({templateId:'goddess_descent'},{ownKeys(){throw new Error('trap');}}),'ownKeys trap throw');
bad(new Proxy({templateId:'goddess_descent'},{getPrototypeOf(){throw new Error('trap');}}),'getPrototypeOf trap throw');
const revoked=Proxy.revocable({templateId:'goddess_descent'},{}); revoked.revoke();
bad(revoked.proxy,'revoked proxy');
bad(new Proxy({templateId:'goddess_descent'},{getOwnPropertyDescriptor:()=>({get(){throw new Error('x');},enumerable:true,configurable:true})}),'proxy accessor descriptor');
// get trap은 스냅샷이 호출하지 않음 (descriptor만 읽음)
t(planCutscene(new Proxy({templateId:'goddess_descent'},{get(){throw new Error('get');}})).ok===true,'get trap not invoked');
// 닷 반례: JSON __proto__ 상속 변조/오염 금지
bad(JSON.parse('{"__proto__":{"templateId":"goddess_descent"}}'),'json proto only');
bad(JSON.parse('{"__proto__":{"halo":true},"templateId":"goddess_descent"}'),'json proto plus valid id');
t(({}).templateId===undefined&&Object.prototype.templateId===undefined&&({}).halo===undefined,'no prototype pollution');
// 닷 반례: symbol 키 허용 금지
bad({templateId:'goddess_descent',[Symbol('x')]:1},'symbol extra key');
// 그 외 입력 계약: 세 키 own data descriptor만
bad({templateId:'goddess_descent',extra:1},'extra key');
bad(Object.create({templateId:'goddess_descent'}),'inherited templateId');
bad(['goddess_descent'],'array input');
const haloGetter={templateId:'goddess_descent'}; Object.defineProperty(haloGetter,'halo',{get(){throw new Error('x');}});
bad(haloGetter,'halo getter');
bad({templateId:'goddess_descent',halo:undefined},'halo undefined present');
t(planCutscene(Object.assign(Object.create(null),{templateId:'goddess_descent'})).ok===true,'null-proto input ok');
t(planCutscene({templateId:'goddess_descent',halo:false,darkAura:true}).fx.halo===false,'explicit fx');
// 자막 폰트 계약 (초코 폰트 통일)
t(SUBTITLE_FONT.family==='Noto Serif KR','font family');
t(JSON.stringify(SUBTITLE_FONT.fallbacks)===JSON.stringify(['Gowun Batang','AppleMyungjo','serif']),'font fallbacks');
t(SUBTITLE_FONT.fontFamily==="'Noto Serif KR','Gowun Batang','AppleMyungjo',serif",'font stack');
t(SUBTITLE_FONT.weightMin===500&&SUBTITLE_FONT.weightMax===600,'font weight 500-600');
t(SUBTITLE_FONT.letterSpacingMinEm===0.04&&SUBTITLE_FONT.letterSpacingMaxEm===0.08&&SUBTITLE_FONT.letterSpacingEm>=0.04&&SUBTITLE_FONT.letterSpacingEm<=0.08,'letter spacing range');
t(SUBTITLE_FONT.color==='#f2e6cf'&&SUBTITLE_FONT.accentColor==='#e8cfa0','subtitle colors');
t(SUBTITLE_FONT.textShadow==='0 2px 10px rgba(0,0,0,0.85)','subtitle shadow');
t(g.subtitleFont===SUBTITLE_FONT&&g.subtitles[0].style===SUBTITLE_FONT,'subtitle style attached');
t(planCutscene({templateId:'opening_trailer'}).subtitleFont===SUBTITLE_FONT,'trailer subtitle font contract');

// v4.3.3 여운 엔딩: 바로 끊지 않음
t(g.ending.holdSec===1&&g.ending.fadeSec===3&&g.ending.musicFadeSec===3,'goddess lingering ending');
t(g.effectiveDurationSec===16,'goddess effective 16s');
t(f.ending.fadeSec===1.5&&f.effectiveDurationSec===22,'father ending');
t(planCutscene({templateId:'opening_trailer'}).effectiveDurationSec===44,'trailer effective');
// 중세 환경 계약
t(g.environment.houses.includes('half-timber')&&g.environment.roofs.includes('thatch'),'medieval houses');
t(g.environment.windows.includes('amber lattice'),'amber windows');
t(MEDIEVAL_ENVIRONMENT.forbidden.includes('modern suburban houses'),'modern forbidden');
t(Object.isFrozen(MEDIEVAL_ENVIRONMENT)&&Object.isFrozen(MEDIEVAL_ENVIRONMENT.forbidden),'env frozen');
// 타임라인 검증
for(const id of listTemplates()){const p=planCutscene({templateId:id});t(p.timeline.contiguous&&p.timeline.shotsCoverDuration&&p.timeline.dialogueInside,'timeline '+id);}
t(g.timeline.effectiveDurationSec===g.effectiveDurationSec,'timeline effective match');
// 호스트 훅/전달 매니페스트 (계획만, verified/applied false)
t(g.hostHook==='act1_village_plaza_goddess_descent','goddess host hook');
t(f.hostHook==='act1_cottage_chest_flashback','father host hook');
const d=planDelivery({templateId:'goddess_descent'});
t(d.ok&&d.fileName==='muse-goddess-descent-21x9.mp4'&&d.effectiveDurationSec===16,'delivery manifest');
t(d.checksumRequired===true&&d.frameSheetRequired===true,'delivery evidence required');
t(d.verified===false&&d.applied===false,'delivery not verified');
t(d.subtitleFont===SUBTITLE_FONT&&d.renderQa===RENDER_QA,'delivery contracts');
t(planDelivery({templateId:'nope'}).ok===false,'delivery unknown fail');
t(planDelivery(null).ok===false,'delivery null fail');
const dEvil={}; Object.defineProperty(dEvil,'templateId',{get(){throw new Error('x');}});
t(planDelivery(dEvil).ok===false,'delivery getter blocked');
t(planDelivery({templateId:'__proto__'}).ok===false,'delivery proto fail');
t(RENDER_QA.length>=5&&Object.isFrozen(RENDER_QA),'render qa checklist');

// v4.3.3 실사용 레이어
const rp=buildRenderPrompt({templateId:'goddess_descent'});
t(rp.ok&&rp.prompt.includes('half-timber')&&rp.prompt.includes('Brave hero'),'render prompt');
t(rp.negativePrompt.includes('modern suburban'),'negative prompt');
t(buildRenderPrompt({templateId:'__proto__'}).ok===false,'prompt proto fail');
const st=planSubtitleTrack({templateId:'goddess_descent'});
t(st.ok&&st.webvtt.startsWith('WEBVTT')&&st.webvtt.includes('등불'),'vtt');
t(st.cues[0].from===8.5,'cue timing');
t(planSubtitleTrack({templateId:'father_flashback'}).cues.length===0,'no cues father');
const am=planAudioMix({templateId:'goddess_descent'});
t(am.ok&&am.ducking.length===1&&am.music.fadeOutSec===3,'audio mix duck/fade');
t(planAudioMix({templateId:'father_flashback'}).sfx.some(x=>x.name==='door creak'),'door sfx mix');
t(planPlayback({templateId:'goddess_descent',state:'idle',event:'load'}).to==='loading','fsm load');
t(planPlayback({templateId:'goddess_descent',state:'playing',event:'skip'}).ok,'fsm skip');
t(planPlayback({templateId:'goddess_descent',state:'idle',event:'end'}).ok===false,'fsm invalid');
t(planPlayback({templateId:'goddess_descent',state:'playing',event:'constructor'}).ok===false,'fsm event proto');
const pbEvil={templateId:'goddess_descent',state:'playing'}; Object.defineProperty(pbEvil,'event',{get(){throw new Error('x');}});
t(planPlayback(pbEvil).ok===false,'fsm getter blocked');
const rc={templateId:'goddess_descent',fileName:'muse-goddess-descent-21x9.mp4',checksum:'a'.repeat(64),frameSheet:true,aspect:'21:9',durationSec:16,sizeBytes:9000000};
t(validateDeliveryReceipt(rc).ok&&validateDeliveryReceipt(rc).verified===false,'receipt structure');
t(validateDeliveryReceipt({...rc,checksum:'xyz'}).ok===false,'receipt checksum');
t(validateDeliveryReceipt({...rc,durationSec:12}).ok===false,'receipt duration');
t(validateDeliveryReceipt({...rc,frameSheet:false}).ok===false,'receipt framesheet');
t(validateDeliveryReceipt({...rc,sizeBytes:NaN}).ok===false,'receipt NaN size');
const mb=estimateMobileBudget({templateId:'goddess_descent'});
t(mb.ok&&mb.estimatedSizeMB===5&&mb.preload==='metadata','mobile budget');
t(estimateMobileBudget({templateId:'goddess_descent',maxBitrateMbps:99}).ok===false,'bitrate cap');
t(estimateMobileBudget({templateId:'goddess_descent',maxBitrateMbps:Infinity}).ok===false,'bitrate inf');

// v4.3.4
const el=planEncodeLadder({templateId:'goddess_descent'});
t(el.ok&&el.tiers.length===3&&el.defaultTier==='mobile','encode ladder');
t(el.tiers.every(x=>x.height%2===0&&x.width%2===0),'even dimensions');
t(el.tiers[0].estimatedSizeMB===5&&el.tiers[1].height===720,'ladder sizes');
t(planEncodeLadder({templateId:'constructor'}).ok===false,'ladder proto fail');
const he=planHostElement({templateId:'goddess_descent'});
t(he.ok&&he.attributes.playsInline===true&&he.attributes.autoplay===false,'host element');
t(he.subtitleStyle.fontFamily.includes('Noto Serif KR')&&he.skip.allowed,'host subtitle/skip');
t(planHostElement({templateId:'goddess_descent',reducedMotion:true}).reducedMotion.action.includes('poster'),'reduced motion');
t(planHostElement({templateId:'goddess_descent',reducedMotion:'yes'}).ok===false,'reduced motion type');
const q=planCutsceneQueue({seenTemplateIds:['father_flashback']});
t(q.ok&&q.queue.length===2&&q.queue[0].templateId==='opening_trailer'&&q.queue[1].templateId==='goddess_descent','queue canonical order');
t(planCutsceneQueue({seenTemplateIds:[]}).queue.length===3,'queue empty seen');
t(planCutsceneQueue({seenTemplateIds:['nope']}).ok===false,'queue unknown seen');
t(planCutsceneQueue({seenTemplateIds:['father_flashback','father_flashback']}).ok===false,'queue dup seen');
const sparse=[]; sparse.length=1;
t(planCutsceneQueue({seenTemplateIds:sparse}).ok===false,'queue sparse seen');
const getterSeen=[]; Object.defineProperty(getterSeen,'0',{get(){throw new Error('x');},enumerable:true,configurable:true}); getterSeen.length=1;
t(planCutsceneQueue({seenTemplateIds:getterSeen}).ok===false,'queue getter seen');
t(planCutsceneQueue({seenTemplateIds:'father_flashback'}).ok===false,'queue seen type');
// P1 큐 Proxy: descriptor 스냅샷만 읽고 get trap은 호출하지 않음 (TOCTOU 재큐잉 차단)
let queueGets=0;
const lyingSeen=new Proxy(['father_flashback'],{get(t2,k,r){queueGets++;return k==='0'?'goddess_descent':Reflect.get(t2,k,r);}});
const qProxy=planCutsceneQueue({seenTemplateIds:lyingSeen});
t(qProxy.ok&&queueGets===0&&qProxy.seenCount===1&&!qProxy.queue.some(x=>x.templateId==='father_flashback'),'queue proxy get not invoked, seen not requeued');
t(planCutsceneQueue({seenTemplateIds:new Proxy(['father_flashback'],{get(){throw new Error('get');}})}).ok===true,'queue proxy get-throw not invoked');
t(planCutsceneQueue({seenTemplateIds:new Proxy(['father_flashback'],{ownKeys(){throw new Error('ownKeys');}})}).ok===false,'queue proxy ownKeys throw fail-closed');
t(planCutsceneQueue({seenTemplateIds:new Proxy(['father_flashback'],{getOwnPropertyDescriptor(){throw new Error('desc');}})}).ok===false,'queue proxy descriptor throw fail-closed');
const revokedSeen=Proxy.revocable(['father_flashback'],{}); revokedSeen.revoke();
t(planCutsceneQueue({seenTemplateIds:revokedSeen.proxy}).ok===false,'queue revoked proxy fail-closed');
const extraSeen=['father_flashback']; extraSeen.extra='x';
t(planCutsceneQueue({seenTemplateIds:extraSeen}).ok===false,'queue extra prop');
const symbolSeen=['father_flashback']; symbolSeen[Symbol('s')]='x';
t(planCutsceneQueue({seenTemplateIds:symbolSeen}).ok===false,'queue symbol prop');
t(planCutsceneQueue({seenTemplateIds:Object.freeze(['father_flashback','goddess_descent'])}).queue.length===1,'queue frozen seen');

// v4.4.0 상용화 게이트
const allEv={}; for(const g of RELEASE_GATES) allEv[g]=true;
const gate=evaluateReleaseGate({templateId:'goddess_descent',evidence:allEv});
t(gate.ok&&gate.structureComplete&&gate.releaseReady===false&&gate.verified===false,'gate complete but not releaseReady');
const gate2=evaluateReleaseGate({templateId:'goddess_descent',evidence:{'render-frames-checked':true}});
t(gate2.ok&&gate2.gatesMissing.length===RELEASE_GATES.length-1,'gate missing listed');
t(evaluateReleaseGate({templateId:'goddess_descent',evidence:{bogus:true}}).ok===false,'gate unknown');
const evEvil={}; Object.defineProperty(evEvil,'render-frames-checked',{get(){throw new Error('x');}});
t(evaluateReleaseGate({templateId:'goddess_descent',evidence:evEvil}).ok===false,'gate getter blocked');
t(evaluateReleaseGate({templateId:'__proto__',evidence:allEv}).ok===false,'gate proto');
const acc=planAccessibility({templateId:'goddess_descent',reducedMotion:true});
t(acc.ok&&acc.captions.font===SUBTITLE_FONT&&acc.reducedMotion.action.includes('poster'),'accessibility');
t(planAccessibility({templateId:'goddess_descent',captions:'yes'}).ok===false,'accessibility type');
t(planErrorRecovery({templateId:'goddess_descent',errorKind:'network',attempt:1}).retry===true,'retry network');
t(planErrorRecovery({templateId:'goddess_descent',errorKind:'network',attempt:3}).retry===false,'retry cap');
t(planErrorRecovery({templateId:'goddess_descent',errorKind:'rate-limited',attempt:1}).retry===false,'429 no retry');
t(planErrorRecovery({templateId:'goddess_descent',errorKind:'approval-denied',attempt:1}).fallback==='stop-and-report','approval no retry');
t(planErrorRecovery({templateId:'goddess_descent',errorKind:'constructor',attempt:1}).ok===false,'error proto');
t(planTelemetry({templateId:'goddess_descent',event:'ended'}).piiAllowed===false,'telemetry no pii');
t(planTelemetry({templateId:'goddess_descent',event:'user_id'}).ok===false,'telemetry event allowlist');
t(checkHostCompat({hostMajor:4}).compatible===true,'compat major');
t(checkHostCompat({hostMajor:3}).ok===false,'compat mismatch');
t(checkHostCompat({hostMajor:'4'}).ok===false,'compat type');
// v4.4.1 닷 잔여 3건
const qAll=planCutsceneQueue({seenTemplateIds:[]});
t(qAll.queue.map(x=>x.templateId).join(',')==='opening_trailer,father_flashback,goddess_descent','queue order opening>father>goddess');
t(qAll.queue.every((x,i)=>x.order===i+1&&typeof x.trigger==='string'&&x.trigger.length>0),'queue triggers');
t(QUEUE_ORDER.length===3&&QUEUE_ORDER[2].trigger==='act1-village-plaza-first-arrival','queue order export');
const mob=el.tiers[0];
const rcMob={...rc,fileName:mob.fileName};
const vMob=validateDeliveryReceipt(rcMob);
t(vMob.ok&&vMob.tier==='mobile'&&vMob.width===1280&&vMob.height===mob.height&&vMob.checksum===rc.checksum,'mobile tier receipt inferred');
t(validateDeliveryReceipt({...rcMob,tier:'mobile',width:1280,height:mob.height}).ok,'mobile tier receipt explicit');
t(validateDeliveryReceipt({...rcMob,tier:'standard'}).ok===false,'tier mismatch blocked');
t(validateDeliveryReceipt({...rcMob,width:1680}).ok===false,'resolution mismatch blocked');
t(validateDeliveryReceipt({...rcMob,height:720}).ok===false,'height mismatch blocked');
t(validateDeliveryReceipt({...rc,fileName:el.tiers[2].fileName,tier:'master',width:2560,height:el.tiers[2].height}).ok,'master tier receipt');
t(validateDeliveryReceipt({...rc,tier:'mobile'}).ok===false,'delivery file with mobile tier blocked');
t(el.tiers.every((x,i)=>x.name===ENCODE_TIERS[i].name&&x.receipt.tier===x.name&&x.receipt.fileName===x.fileName&&x.receipt.width===x.width),'ladder receipt mapping');
t(validateDeliveryReceipt(rc).tier==='delivery','legacy delivery tier');
const pbLoad=planPlayback({templateId:'goddess_descent',state:'idle',event:'load'});
t(pbLoad.ok&&pbLoad.to==='loading'&&pbLoad.skippable===true,'idle->loading skippable');
t(planPlayback({templateId:'goddess_descent',state:'loading',event:'reset'}).to==='idle','loading reset');
t(planPlayback({templateId:'goddess_descent',state:'playing',event:'reset'}).to==='idle','playing reset');
t(planPlayback({templateId:'goddess_descent',state:'playing',event:'skip'}).skippable===false,'skipped not skippable');
t(pbLoad.fadeMs===3000&&pbLoad.maxFadeMs===3000&&MAX_FADE_MS===3000,'fade single contract 3000');
t(Object.values(PLAYBACK_CONTRACT.fadeMsByTemplate).every(v=>v<=MAX_FADE_MS),'all fades within max');
t(PLAYBACK_CONTRACT.skippableStates.join(',')==='loading,playing,paused','skippable states contract');

// v4.5.0
const sl=planShotList({templateId:'goddess_descent'});
t(sl.ok&&sl.shots.length===3&&sl.totalSec===12&&sl.shots[1].camera.includes('tilt'),'shot list');
t(planShotList({templateId:'constructor'}).ok===false,'shot inherited blocked');
t(planColorGrade({templateId:'father_flashback'}).grade.look.includes('amber'),'grade');
t(planLoudness({templateId:'goddess_descent'}).integratedLufs===-16,'loudness');
t(planLoudness({templateId:'opening_trailer'}).loudnessRangeLu===12,'loudness trailer');
const po=planPoster({templateId:'goddess_descent'});
t(po.ok&&po.frameAtSec===6&&po.fileName.endsWith('poster-21x9.jpg'),'poster');
const lo=planLocalization({templateId:'goddess_descent'});
t(lo.ok&&lo.pairs[0].subtitleText.includes('등불')&&lo.pairs[0].font.family==='Noto Serif KR','localization ko');
t(planLocalization({templateId:'goddess_descent',subtitleLang:'en'}).pairs[0].subtitleText.includes('lantern'),'localization en');
t(planLocalization({templateId:'goddess_descent',subtitleLang:'ja'}).ok===false,'localization bad lang');
const evilLoc={}; Object.defineProperty(evilLoc,'templateId',{get(){throw new Error('x');}});
t(planLocalization(evilLoc).ok===false,'localization getter blocked');
t([sl,po,lo].every(x=>x.verified===false&&x.applied===false),'v450 not verified');

// v4.6.0 모듈 90%
const cov=evaluateModuleCoverage();
t(cov.ok&&cov.modulePercent>=90,'coverage >=90 '+cov.modulePercent);
t(cov.hostOnly.includes('actual-render')&&cov.verified===false,'host only separated');
t(MODULE_COVERAGE.filter(x=>x.implemented).length===cov.areasImplemented,'coverage count');
const job=planRenderJob({templateId:'goddess_descent',tier:'mobile',seed:1});
t(job.ok&&job.jobId===planRenderJob({templateId:'goddess_descent',tier:'mobile',seed:1}).jobId,'job deterministic');
t(job.jobId!==planRenderJob({templateId:'goddess_descent',tier:'standard',seed:1}).jobId,'job tier differs');
t(planRenderJob({templateId:'goddess_descent',tier:'4k'}).ok===false,'job bad tier');
t(planRenderJob({templateId:'goddess_descent',seed:-1}).ok===false,'job bad seed');
t(planRenderJob({templateId:'constructor'}).ok===false,'job proto');
const fc=planFrameCheck({templateId:'goddess_descent'});
t(fc.ok&&fc.samples.length===9&&fc.samples[0].atSec===0.1,'frame check samples');
const lay=planSubtitleLayout({templateId:'goddess_descent',viewportWidth:390});
t(lay.ok&&lay.font.family==='Noto Serif KR'&&lay.maxCharsPerLine===18,'subtitle layout mobile');
t(planSubtitleLayout({templateId:'goddess_descent',viewportWidth:10}).ok===false,'layout viewport');
const atl=planAudioTimeline({templateId:'goddess_descent'});
t(atl.ok&&atl.events.some(e=>e.kind==='dialogue')&&atl.events.at(-1).kind==='music-fade','audio timeline');
t(atl.events.every((e,i,a)=>i===0||a[i-1].at<=e.at),'audio sorted');
const man={templateId:'goddess_descent',fileName:el.tiers[0].fileName,checksum:'b'.repeat(64),sizeBytes:5000000,width:1280,height:el.tiers[0].height,durationSec:16};
t(validateAssetManifest(man).ok&&validateAssetManifest(man).verified===false,'manifest structure');
t(validateAssetManifest({...man,width:999}).ok===false,'manifest resolution');
t(validateAssetManifest({...man,checksum:'x'}).ok===false,'manifest checksum');
t(planPreload({templateId:'goddess_descent',network:'offline'}).preload==='poster-plus-text','preload offline');
t(planPreload({templateId:'goddess_descent',network:'5g'}).ok===false,'preload bad net');
const fb=planFallback({templateId:'goddess_descent',errorKind:'decode'});
t(fb.ok&&fb.marksSeen===false&&fb.show.includes('poster'),'fallback');
t(planFallback({templateId:'goddess_descent',errorKind:'constructor'}).ok===false,'fallback proto');
t(planIntegrationChecklist({templateId:'father_flashback'}).hostHook==='act1_cottage_chest_flashback','integration checklist');
t(planCachePolicy({templateId:'goddess_descent'}).cacheKey.includes('4.7.0'),'cache versioned');
t(planSecurityPolicy({templateId:'goddess_descent'}).externalUrlsAllowed===false,'security self only');
t(planVersionMigration({fromVersion:'4.5.0'}).breaking===false,'migration');
t(planVersionMigration({fromVersion:'3.0.0'}).ok===false,'migration unknown');
const evilJob={}; Object.defineProperty(evilJob,'templateId',{get(){throw new Error('x');}});
t(planRenderJob(evilJob).ok===false,'job getter blocked');
t([job,fc,lay,atl,fb].every(x=>x.verified===false&&x.applied===false),'v460 not verified');

// v4.7.0 호스트 전용 3종 계약 100%
t(cov.modulePercent===100&&cov.areasImplemented===cov.areasTotal,'coverage 100');
t(cov.hostEvidenceComplete===false&&cov.contractOnly.length===3,'coverage evidence separate');
const hc=evaluateHostContracts();
t(hc.contractPercent===100&&hc.contracts.length===3&&hc.verified===false,'host contracts 100');
const rc470=planActualRenderContract({templateId:'goddess_descent'});
t(rc470.ok&&rc470.selfVerifyAllowed===false&&rc470.hostEvidenceComplete===false,'render contract');
const rev={templateId:'goddess_descent',jobId:rc470.jobId,canonicalTuple:rc470.canonicalTuple,fileName:rc470.expected.fileName,checksum:'c'.repeat(64),sizeBytes:5000000,width:rc470.expected.width,height:rc470.expected.height,durationSec:rc470.expected.effectiveDurationSec,frameSheet:true};
t(validateRenderEvidence(rev).structureValid===true&&validateRenderEvidence(rev).verified===false,'render evidence structure');
t(validateRenderEvidence({...rev,jobId:'job-fake'}).ok===false,'render evidence job mismatch');
t(validateRenderEvidence({...rev,frameSheet:false}).ok===false,'render evidence framesheet');
const dc=planDevicePlaybackContract({templateId:'goddess_descent',platform:'ios-safari'});
t(dc.ok&&dc.settleOnce===true&&dc.verified===false,'device contract');
t(planDevicePlaybackContract({templateId:'goddess_descent',platform:'constructor'}).ok===false,'device platform proto');
const dev={templateId:'goddess_descent',platform:'ios-safari',attemptId:'attempt-dev-0001',buildSha:'497a93d'.padEnd(40,'0'),moduleVersion:MODULE_VERSION,tier:'mobile',fileName:el.tiers[0].fileName,assetHash:'d'.repeat(64),device:'iPhone',os:'iOS',browser:'Safari',measuredDurationSec:16,fpsP50:60,fpsP95:58,droppedFrames:2,totalFrames:960,startupMs:800,stallCount:0,completed:true,subtitleVisible:true,aspectOk:true};
t(validateDevicePlaybackEvidence(dev).withinBudget===true&&validateDevicePlaybackEvidence(dev).verified===false,'device evidence structure');
t(validateDevicePlaybackEvidence({...dev,droppedFrames:999}).ok===false,'device evidence frames');
const wc=planHostWiringContract({templateId:'father_flashback'});
t(wc.ok&&wc.hostHook==='act1_cottage_chest_flashback'&&wc.ownership.playbackOwners===1,'wiring contract');
t(planHostWiringContract({templateId:'father_flashback',hostHook:'wrong'}).ok===false,'wiring hook mismatch');
const wevEntry={attemptId:'attempt-wire-0001',triggerCount:1,settleCount:1,finalState:'disposed',seenPersisted:true,inputRestored:true,cleanupDone:true};
const wev={templateId:'father_flashback',attemptId:wevEntry.attemptId,buildSha:'497a93d'.padEnd(40,'0'),hostHook:wc.hostHook,moduleVersion:MODULE_VERSION,triggerCount:1,settleCount:1,seenPersisted:true,inputRestored:true,cleanupDone:true,attemptLedger:[wevEntry]};
t(validateHostWiringEvidence(wev).structureValid===true&&validateHostWiringEvidence(wev).applied===false,'wiring evidence structure');
t(validateHostWiringEvidence({...wev,settleCount:2}).ok===false,'wiring settle once');
const evilDc={}; Object.defineProperty(evilDc,'templateId',{get(){throw new Error('x');}});
t(planDevicePlaybackContract(evilDc).ok===false,'device getter blocked');
t([rc470,dc,wc].every(x=>x.verified===false&&x.applied===false&&x.hostEvidenceComplete===false),'v470 not verified');
// ---- v4.7.0 보완 패치 회귀 (닷 8068973139+8069001038 #759, 버전 4.7.0 exact 유지) ----
t(MODULE_VERSION==='4.7.0'&&BLOCK_META.version==='4.7.0','#776 exact 4.7.0 kept');
// 1) 마이그레이션 행렬: 미래/미지원 거부, 명시 버전만 허용
for(const v of ['4.999.999','4.7.1','4.8.0','4.6.1','4.2.0','5.0.0','4.7','v4.6.0'])
  t(planVersionMigration({fromVersion:v}).ok===false,'migration rejects '+v);
for(const v of Object.keys(VERSION_MIGRATION_MATRIX)){
  const m=planVersionMigration({fromVersion:v});
  t(m.ok&&m.toVersion==='4.7.0'&&m.breaking===false&&m.downgrade===false,'migration allows '+v);
}
// 2) 매니페스트: 자체 주입 frameSheet, structureValid != 실제 검증, #776 권위 분리
const man2=validateAssetManifest(man);
t(man2.ok&&man2.structureValid===true&&man2.structureValidIsNotVerification===true,'manifest structure only');
t(man2.frameSheetSource==='self-injected-internal'&&man2.frameSheetVerified===false,'manifest framesheet self-injected');
t(man2.fileHashVerified===false&&man2.checksumVerifiedAgainstBytes===false,'manifest hash unverified');
t(man2.authoritativeVerificationRequired===true&&man2.authoritativeVerifier==='#776','manifest authority #776');
t(man2.verified===false&&man2.applied===false&&man2.hostEvidenceComplete===false,'manifest not verified');
// 3) 캐시 exact 키: 기존 호출 호환 + exact 입력 시 runtime 키, 부분 입력은 exact 주장 금지
const cacheLegacy=planCachePolicy({templateId:'goddess_descent'});
t(cacheLegacy.ok&&cacheLegacy.cacheKey==='dark-muse-video-4.7.0-goddess_descent','cache legacy key');
t(cacheLegacy.exactCacheKey===null&&cacheLegacy.exactKeyComplete===false&&cacheLegacy.missingExactKeyFields.length===4,'cache exact incomplete');
const cacheExact=planCachePolicy({templateId:'goddess_descent',assetId:el.tiers[0].fileName,codec:'h264',tier:'mobile',assetHash:'e'.repeat(64)});
t(cacheExact.ok&&cacheExact.exactKeyComplete===true&&cacheExact.exactCacheKey===cacheExact.runtimeCacheKey,'cache exact key');
t(cacheExact.exactCacheKey.includes(el.tiers[0].fileName)&&cacheExact.exactCacheKey.includes('h264')&&cacheExact.exactCacheKey.includes('mobile')&&cacheExact.exactCacheKey.includes('e'.repeat(64)),'cache exact parts');
t(cacheExact.exactKeyParts.assetHash==='e'.repeat(64)&&cacheExact.cacheKey===cacheLegacy.cacheKey,'cache exact keeps legacy');
t(planCachePolicy({templateId:'goddess_descent',fileName:el.tiers[0].fileName,codec:'h264',tier:'mobile',checksum:'e'.repeat(64)}).exactCacheKey===cacheExact.exactCacheKey,'cache exact aliases');
t(planCachePolicy({templateId:'goddess_descent',tier:'mobile'}).exactCacheKey===null,'cache partial no exact');
t(planCachePolicy({templateId:'goddess_descent',assetId:'x.mp4',codec:'h264',tier:'4k',assetHash:'e'.repeat(64)}).ok===false,'cache bad tier');
t(planCachePolicy({templateId:'goddess_descent',assetId:'x.mp4',codec:'h264',tier:'mobile',assetHash:'xyz'}).ok===false,'cache bad hash');
// 4) 렌더잡: 32-bit hash는 라벨, canonical tuple이 영수증 권위
t(job.jobIdHashBits===32&&job.jobIdIsAuthority===false&&job.receiptAuthority==='canonicalTuple','job hash not authority');
t(job.canonicalTuple===JSON.stringify(['dark_muse_video_engine_v1','4.7.0','goddess_descent','mobile',1]),'job canonical tuple');
t(job.receiptKey===job.canonicalTuple&&job.idempotencyKey===job.canonicalTuple,'job receipt key tuple');
t(typeof job.collisionPolicy==='string'&&job.collisionPolicy.includes('different tuple'),'job collision policy');
t(planRenderJob({templateId:'goddess_descent',tier:'mobile',seed:2}).canonicalTuple!==job.canonicalTuple,'job tuple seed differs');
const {canonicalTuple:_drop,...revNoTuple}=rev;
t(validateRenderEvidence(revNoTuple).ok===false,'render evidence tuple required');
t(validateRenderEvidence({...rev,canonicalTuple:planRenderJob({templateId:'goddess_descent',tier:'mobile',seed:2}).canonicalTuple}).ok===false,'render evidence tuple mismatch');
// 5) 승인 마스터 20.02/13.5초와 계획 템플릿 분리 유지
t(APPROVED_MASTERS.length===2&&APPROVED_MASTERS[0].durationSec===20.02&&APPROVED_MASTERS[1].durationSec===13.5,'approved masters');
t(VIDEO_TEMPLATES.father_flashback.durationSec===20&&VIDEO_TEMPLATES.goddess_descent.durationSec===12,'plan templates unchanged');
t(APPROVED_MASTERS.every(m2=>m2.durationSec!==m2.planDurationSec&&m2.source==='approved-master'),'masters separate from plan');
t(f.durationSec===20&&g.durationSec===12&&g.effectiveDurationSec===16,'plan durations separate from masters');
// 6) 기기 증거 반례: 바인딩 없는 가짜 iOS 1fps/1프레임은 거부, 바인딩 있어도 기준 미달이면 ok/withinBudget false
const devFake={templateId:'goddess_descent',platform:'ios-safari',buildSha:'497a93d',device:'iPhone',os:'iOS',browser:'Safari',fpsP50:1,fpsP95:1,droppedFrames:0,totalFrames:1,startupMs:0,stallCount:0,completed:true,subtitleVisible:true,aspectOk:true};
t(validateDevicePlaybackEvidence(devFake).ok===false,'device fake no binding rejected');
const devLow=validateDevicePlaybackEvidence({...dev,fpsP50:1,fpsP95:1,totalFrames:1,droppedFrames:0,startupMs:0,measuredDurationSec:16});
t(devLow.ok===false&&devLow.withinBudget===false&&devLow.failures.length>=3,'device low fps/frames/startup not within budget');
t(validateDevicePlaybackEvidence({...dev,measuredDurationSec:1,totalFrames:60}).ok===false,'device measured too short');
t(validateDevicePlaybackEvidence({...dev,moduleVersion:'4.7.1'}).ok===false,'device module version binding');
t(validateDevicePlaybackEvidence({...dev,assetHash:'xyz'}).ok===false,'device asset hash binding');
t(validateDevicePlaybackEvidence({...dev,fileName:el.tiers[1].fileName}).ok===false,'device asset file binding');
t(validateDevicePlaybackEvidence({...dev,buildSha:'497a93d'}).ok===false,'device exact build sha');
t(validateDevicePlaybackEvidence({...dev,os:'Android',browser:'Chrome'}).ok===false,'device platform label binding');
const devOk=validateDevicePlaybackEvidence(dev);
t(devOk.ok&&devOk.withinBudget===true&&devOk.attemptId===dev.attemptId&&devOk.verified===false&&devOk.hostEvidenceComplete===false,'device normal passes structure only');
// 7) 배선 증거 반례: trigger 999/settle 1은 원장 대조로 거부, attempt 1:1 원장만 통과
const {attemptId:_a,attemptLedger:_l,...wevLegacy}=wev;
t(validateHostWiringEvidence({...wevLegacy,triggerCount:999,settleCount:1}).ok===false,'wiring 999/1 no ledger rejected');
t(validateHostWiringEvidence({...wev,triggerCount:999,settleCount:1}).ok===false,'wiring 999/1 ledger mismatch');
t(validateHostWiringEvidence({...wev,attemptLedger:[{...wevEntry,triggerCount:999}]}).ok===false,'wiring ledger not 1-to-1');
t(validateHostWiringEvidence({...wev,attemptLedger:[{...wevEntry,attemptId:'attempt-other-01'}]}).ok===false,'wiring attempt not in ledger');
t(validateHostWiringEvidence({...wev,attemptLedger:[{...wevEntry,finalState:'playing'}]}).ok===false,'wiring not disposed');
t(validateHostWiringEvidence({...wev,attemptLedger:[{...wevEntry,cleanupDone:false}]}).ok===false,'wiring cleanup incomplete');
t(validateHostWiringEvidence({...wev,attemptLedger:[wevEntry,wevEntry],triggerCount:2,settleCount:2}).ok===false,'wiring duplicate attempt');
const wev2Entry={...wevEntry,attemptId:'attempt-wire-0002'};
t(validateHostWiringEvidence({...wev,attemptLedger:[wevEntry,wev2Entry],triggerCount:2,settleCount:2}).ok===true,'wiring two attempts 1-to-1 each');
t(validateHostWiringEvidence(wev).ok===true&&validateHostWiringEvidence(wev).hostEvidenceComplete===false,'wiring normal passes structure only');
// 8) 권위 증거 없이 release-ready 금지
t(gate.releaseReady===false&&hc.hostEvidenceComplete===false&&cov.hostEvidenceComplete===false,'no release-ready without authority');
t([man2,cacheExact,job,devOk].every(x=>x.verified===false&&x.applied===false),'patch outputs not verified/applied');


// DOT 반례: 승인 여신 master 13.5s(405f/30fps)는 계획 16s 기준으로 오판 금지
const devMaster=validateDevicePlaybackEvidence({...dev,measuredDurationSec:13.5,fpsP50:30,fpsP95:30,totalFrames:405,droppedFrames:0,startupMs:100});
t(devMaster.ok===true&&devMaster.withinBudget===true,'goddess approved master 13.5 within budget');
t(devMaster.expectedDurationSec===13.5&&devMaster.planEffectiveDurationSec===16&&devMaster.measurementScope==='approved-master','master vs plan scope separated');
t(dc.expectedDurationSec===13.5&&dc.planEffectiveDurationSec===16,'device contract master scope');
// 닷 HOLD 8070798549: canonical master exact tuple + durationSec strict
const canonF=lookupCanonicalMasterAsset({templateId:'father_flashback',tier:'mobile',codec:'h264',container:'mp4'});
t(canonF.ok&&canonF.assetId==='father_flashback_mobile_h264'&&canonF.durationSec===20.02&&canonF.durationMs===20020,'canonical father 20.02 exact');
t(canonF.fileName==='muse-father-flashback-mobile-21x9.mp4'&&canonF.width===1280&&canonF.height===548&&canonF.aspect==='21:9','canonical father file/resolution');
const canonG=lookupCanonicalMasterAsset({templateId:'goddess_descent',tier:'mobile',codec:'h264',container:'mp4'});
t(canonG.ok&&canonG.assetId==='goddess_descent_mobile_h264'&&canonG.durationSec===13.5&&canonG.durationMs===13500,'canonical goddess 13.5 exact');
t(CANONICAL_MASTER_ASSETS.length===24&&CANONICAL_CODEC_CONTAINERS.length===4,'canonical tuple count 2x3x4');
t(CANONICAL_MASTER_ASSETS.every(a=>a.ok&&a.assetId===a.templateId+'_'+a.tier+'_'+a.codec&&a.verified===false&&a.applied===false&&a.releaseReady===false),'canonical assetIds exact, not verified');
t(!CANONICAL_MASTER_ASSETS.some(a=>a.assetId==='father_flashback_fake'),'fake assetId not canonical');
t(lookupCanonicalMasterAsset({templateId:'opening_trailer',tier:'mobile',codec:'h264',container:'mp4'}).ok===false,'no master no canonical');
t(lookupCanonicalMasterAsset({templateId:'father_flashback',tier:'mobile',codec:'h264',container:'webm'}).ok===false,'h264/webm non-canonical');
t(lookupCanonicalMasterAsset({templateId:'father_flashback',tier:'4k',codec:'h264',container:'mp4'}).ok===false,'unknown tier non-canonical');
t(lookupCanonicalMasterAsset({templateId:'father_flashback',tier:'mobile',codec:'h264'}).ok===false,'canonical requires container');
t(canonF.hostAuthorityRequiredForGame===true&&canonF.structureValidIsNotVerification===true,'canonical is not authority');
for(const v of ['bad','20.02',NaN,Infinity,-Infinity,0,-20.02,null,undefined,{},[]]) t(isStrictPositiveDurationSec(v)===false,'strict duration rejects '+String(v));
t(isStrictPositiveDurationSec(20.02)===true&&isStrictPositiveDurationSec(13.5)===true,'strict duration accepts masters');
// durationSec:'bad' NaN 우회: 영수증/렌더증거/매니페스트 전부 거부
const receiptBase={templateId:'father_flashback',fileName:'muse-father-flashback-mobile-21x9.mp4',checksum:'a'.repeat(64),frameSheet:true,aspect:'21:9',sizeBytes:5000000,tier:'mobile',width:1280,height:548};
t(validateDeliveryReceipt({...receiptBase,durationSec:'bad'}).ok===false,'receipt durationSec bad string rejected');
t(validateDeliveryReceipt({...receiptBase,durationSec:NaN}).ok===false,'receipt durationSec NaN rejected');
t(validateAssetManifest({templateId:'father_flashback',fileName:'muse-father-flashback-mobile-21x9.mp4',checksum:'a'.repeat(64),sizeBytes:5000000,width:1280,height:548,durationSec:'bad'}).ok===false,'manifest durationSec bad string rejected');
t(validateRenderEvidence({...rev,durationSec:'bad'}).ok===false,'render evidence durationSec bad string rejected');
const wc2=planHostWiringContract({templateId:'father_flashback'});
t(wc2.hostAuthorityRequiredForGame===true&&wc2.previewSeparatedFromGame===true&&wc2.releaseReady===false,'wiring contract host authority + preview separation');
t(wc2.gameCompletionRequires.includes('cleanup-ok')&&wc2.gameCompletionRequires.includes('seen-persisted')&&wc2.gameCompletionRequires.includes('host-receipt')&&wc2.gameCompletionRequires.includes('active-wall-time'),'game completion requires cleanup/seen/receipt/wall-time');
console.log(`PASS ${n}/${n}`);
