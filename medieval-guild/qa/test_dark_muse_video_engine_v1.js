import assert from 'node:assert';
import {planCutscene,listTemplates,MODULE_VERSION,SUBTITLE_FONT,VIDEO_TEMPLATES} from '../modules/dark_muse_video_engine_v1.js';
let n=0; const t=(c,m)=>{assert(c,m);n++;};
const bad=(input,m)=>t(planCutscene(input).ok===false,m);
t(MODULE_VERSION==='4.3.1','version');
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
console.log(`PASS ${n}/${n}`);
