import assert from 'node:assert';
import {planCutscene,planDelivery,listTemplates,MODULE_VERSION,SUBTITLE_FONT,VIDEO_TEMPLATES,MEDIEVAL_ENVIRONMENT,RENDER_QA} from '../modules/dark_muse_video_engine_v1.js';
let n=0; const t=(c,m)=>{assert(c,m);n++;};
const bad=(input,m)=>t(planCutscene(input).ok===false,m);
t(MODULE_VERSION==='4.3.2','version');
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

// v4.3.2 여운 엔딩: 바로 끊지 않음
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
console.log(`PASS ${n}/${n}`);
