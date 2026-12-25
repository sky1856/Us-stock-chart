// 다크뮤즈 영상엔진 v4.3.2 — 순수 로직 컷신 계획 모듈 (렌더/업로드/본편 배선 없음)
// v4.3.2: 여운 엔딩(홀드+페이드), 중세 환경 계약, 호스트 훅/전달 매니페스트, 타임라인 검증
export const MODULE_ID='dark_muse_video_engine_v1';
export const MODULE_VERSION='4.3.2';
export const BLOCK_META=Object.freeze({id:MODULE_ID,version:MODULE_VERSION,kind:'pure',deps:Object.freeze([])});

// 중세 환경 계약: 배경 집은 현대풍 금지. 렌더 프롬프트/프레임 검수 공통 기준.
export const MEDIEVAL_ENVIRONMENT=Object.freeze({
  houses:'half-timber wood frame with stone lower walls',
  roofs:'steep slate or thatch gable roofs, stone chimneys',
  windows:'amber lattice windows, iron lanterns',
  forbidden:Object.freeze(['modern suburban houses','flat roofs','glass curtain walls','electric street lights','cars','signage text'])});

const TEMPLATES=Object.freeze(Object.assign(Object.create(null),{
  father_flashback:Object.freeze({id:'father_flashback',aspect:'21:9',durationSec:20,shots:Object.freeze([
    Object.freeze({id:'sword_in_chest',from:0,to:7,action:'legendary knight father places sword in oak chest with both hands, closes lid'}),
    Object.freeze({id:'dark_aura',from:7,to:13,action:'demon-consumed soul: dark aura rises, eyes glow red'}),
    Object.freeze({id:'leave',from:13,to:20,action:'walks out wooden door into storm, door creaks shut, fade to black'})]),
    music:Object.freeze({style:'grand orchestral',cue:'low strings swell to brass'}),
    sfx:Object.freeze(['armor','wooden chest','door creak','wind']),dialogue:Object.freeze([]),
    environment:Object.freeze({setting:'warm hearth-lit medieval wooden cottage interior',houses:MEDIEVAL_ENVIRONMENT.houses,roofs:MEDIEVAL_ENVIRONMENT.roofs,windows:MEDIEVAL_ENVIRONMENT.windows}),
    ending:Object.freeze({holdSec:0.5,fadeSec:1.5,fadeTo:'black',musicFadeSec:1.5}),
    hostHook:'act1_cottage_chest_flashback'}),
  goddess_descent:Object.freeze({id:'goddess_descent',aspect:'21:9',durationSec:12,shots:Object.freeze([
    Object.freeze({id:'bonfire',from:0,to:4,action:'village plaza bonfire at dusk, embers rise, silence falls'}),
    Object.freeze({id:'descent',from:4,to:8,action:'moonlight beam, platinum long hair goddess descends with halo'}),
    Object.freeze({id:'line',from:8,to:12,action:'gentle smile to camera, hand extended, golden afterglow'})]),
    music:Object.freeze({style:'luxurious harp orchestra',cue:'harp arpeggio, warm strings'}),
    sfx:Object.freeze(['bonfire crackle','soft wind']),
    dialogue:Object.freeze([Object.freeze({at:8.5,lang:'en',voice:'elegant mysterious goddess',text:'Brave hero, light the lantern.',subtitleKo:'용사여, 등불을 밝혀라'})]),
    environment:Object.freeze({setting:'small medieval village plaza at dusk, central bonfire first lantern shrine',houses:MEDIEVAL_ENVIRONMENT.houses,roofs:MEDIEVAL_ENVIRONMENT.roofs,windows:MEDIEVAL_ENVIRONMENT.windows}),
    ending:Object.freeze({holdSec:1,fadeSec:3,fadeTo:'golden afterglow then black',musicFadeSec:3}),
    hostHook:'act1_village_plaza_goddess_descent'}),
  opening_trailer:Object.freeze({id:'opening_trailer',aspect:'21:9',durationSec:41,shots:Object.freeze([
    Object.freeze({id:'empty_throne',from:0,to:8,action:'empty throne and crown, king vanished'}),
    Object.freeze({id:'heirloom',from:8,to:16,action:'hero grips father sword in cottage'}),
    Object.freeze({id:'pilgrims',from:16,to:28,action:'lantern princess, goddess, four pilgrims journey'}),
    Object.freeze({id:'siege_title',from:28,to:41,action:'siege, lord oath, DARK SALT title'})]),
    music:Object.freeze({style:'grand orchestral trailer',cue:'choir and brass climax'}),
    sfx:Object.freeze(['wind','bells']),dialogue:Object.freeze([]),
    environment:Object.freeze({setting:'medieval castle, cottage and village',houses:MEDIEVAL_ENVIRONMENT.houses,roofs:MEDIEVAL_ENVIRONMENT.roofs,windows:MEDIEVAL_ENVIRONMENT.windows}),
    ending:Object.freeze({holdSec:1,fadeSec:2,fadeTo:'black',musicFadeSec:2}),
    hostHook:'opening_trailer'})
}));
export const VIDEO_TEMPLATES=TEMPLATES;

// 렌더 후 프레임 검수 체크리스트: 계획 통과가 실제 영상 품질을 보증하지 않음
export const RENDER_QA=Object.freeze([
  'first/mid/last frames checked against template shots',
  'medieval houses: half-timber, stone, slate/thatch roofs, amber lattice windows',
  'no modern objects, no unintended text/logo/UI',
  'subtitle font is Noto Serif KR contract, readable on mobile',
  'dialogue, music and sfx present; ending hold and fade not hard-cut',
  'aspect 21:9 and effective duration match plan']);

export const SUBTITLE_FONT=Object.freeze({
  family:'Noto Serif KR',
  fallbacks:Object.freeze(['Gowun Batang','AppleMyungjo','serif']),
  fontFamily:"'Noto Serif KR','Gowun Batang','AppleMyungjo',serif",
  weightMin:500,weightMax:600,
  letterSpacingMinEm:0.04,letterSpacingMaxEm:0.08,letterSpacingEm:0.06,
  color:'#f2e6cf',accentColor:'#e8cfa0',
  textShadow:'0 2px 10px rgba(0,0,0,0.85)'});

const ALLOWED_KEYS=new Set(['templateId','halo','darkAura']);
function snapshotInput(input){
  try{
    if(input===null||typeof input!=='object'||Array.isArray(input)) return null;
    const proto=Object.getPrototypeOf(input);
    if(proto!==Object.prototype&&proto!==null) return null;
    const descriptors=Object.getOwnPropertyDescriptors(input);
    const keys=Reflect.ownKeys(descriptors);
    if(keys.length===0||keys.length>ALLOWED_KEYS.size) return null;
    const out=Object.create(null);
    for(const k of keys){
      if(typeof k!=='string'||!ALLOWED_KEYS.has(k)) return null;
      const d=descriptors[k];
      if(!d||typeof d!=='object'||!('value' in d)) return null;
      out[k]=d.value;
    }
    if(!Object.hasOwn(out,'templateId')) return null;
    return out;
  }catch{ return null; }
}
const fail=r=>Object.freeze({ok:false,reason:r,verified:false,applied:false});

// 내부 템플릿 전용 타임라인 검증 (외부 객체를 받지 않음: 위조 계획으로 통과 주장 금지)
function timelineCheck(t){
  let cursor=0,contiguous=true;
  for(const s of t.shots){ if(s.from!==cursor||!(s.to>s.from)) contiguous=false; cursor=s.to; }
  const dialogueInside=t.dialogue.every(d=>d.at>=0&&d.at<t.durationSec);
  return Object.freeze({contiguous,shotsEndSec:cursor,durationSec:t.durationSec,
    shotsCoverDuration:cursor===t.durationSec,dialogueInside,
    endingHoldSec:t.ending.holdSec,endingFadeSec:t.ending.fadeSec,
    effectiveDurationSec:t.durationSec+t.ending.holdSec+t.ending.fadeSec});
}

export function planCutscene(input){
  try{
    const s=snapshotInput(input);
    if(!s) return fail('invalid-input');
    if(typeof s.templateId!=='string'||!Object.hasOwn(TEMPLATES,s.templateId)) return fail('unknown-template');
    const t=TEMPLATES[s.templateId];
    const halo=Object.hasOwn(s,'halo')?s.halo:(s.templateId==='goddess_descent');
    const aura=Object.hasOwn(s,'darkAura')?s.darkAura:(s.templateId==='father_flashback');
    if(typeof halo!=='boolean'||typeof aura!=='boolean') return fail('invalid-fx');
    const subs=t.dialogue.map(d=>Object.freeze({from:d.at,to:Math.min(t.durationSec,d.at+3),text:d.subtitleKo,lang:'ko',style:SUBTITLE_FONT}));
    const timeline=timelineCheck(t);
    return Object.freeze({ok:true,moduleId:MODULE_ID,version:MODULE_VERSION,templateId:t.id,aspect:t.aspect,
      durationSec:t.durationSec,effectiveDurationSec:timeline.effectiveDurationSec,
      shots:t.shots,music:t.music,sfx:t.sfx,dialogue:t.dialogue,subtitles:Object.freeze(subs),
      subtitleFont:SUBTITLE_FONT,environment:t.environment,ending:t.ending,hostHook:t.hostHook,
      timeline,renderQa:RENDER_QA,
      fx:Object.freeze({halo,darkAura:aura,grandeur:'grand-luxurious'}),
      renderRequired:true,verified:false,applied:false,
      note:'plan only: actual video render, host wiring and merge are separate'});
  }catch{ return fail('invalid-input'); }
}

// 전달 매니페스트 계획: 파일명/훅/검수 항목만. 실제 파일 존재·다운로드·배선은 호스트 확인 별도.
export function planDelivery(input){
  try{
    const plan=planCutscene(input);
    if(!plan.ok) return plan;
    return Object.freeze({ok:true,moduleId:MODULE_ID,version:MODULE_VERSION,templateId:plan.templateId,
      fileName:'muse-'+plan.templateId.replaceAll('_','-')+'-21x9.mp4',
      aspect:plan.aspect,effectiveDurationSec:plan.effectiveDurationSec,hostHook:plan.hostHook,
      subtitleFont:SUBTITLE_FONT,renderQa:RENDER_QA,
      checksumRequired:true,frameSheetRequired:true,
      verified:false,applied:false,
      note:'delivery plan only: file, checksum, host download and wiring must be confirmed separately'});
  }catch{ return fail('invalid-input'); }
}
export function listTemplates(){return Object.freeze(Object.keys(TEMPLATES));}
