// 다크뮤즈 영상엔진 v4.3.1 — 순수 로직 컷신 계획 모듈 (렌더/업로드/본편 배선 없음)
export const MODULE_ID='dark_muse_video_engine_v1';
export const MODULE_VERSION='4.3.1';
export const BLOCK_META=Object.freeze({id:MODULE_ID,version:MODULE_VERSION,kind:'pure',deps:Object.freeze([])});

const TEMPLATES=Object.freeze(Object.assign(Object.create(null),{
  father_flashback:Object.freeze({id:'father_flashback',aspect:'21:9',durationSec:20,shots:Object.freeze([
    Object.freeze({id:'sword_in_chest',from:0,to:7,action:'legendary knight father places sword in oak chest with both hands, closes lid'}),
    Object.freeze({id:'dark_aura',from:7,to:13,action:'demon-consumed soul: dark aura rises, eyes glow red'}),
    Object.freeze({id:'leave',from:13,to:20,action:'walks out wooden door into storm, door creaks shut, fade to black'})]),
    music:Object.freeze({style:'grand orchestral',cue:'low strings swell to brass'}),
    sfx:Object.freeze(['armor','wooden chest','door creak','wind']),dialogue:Object.freeze([])}),
  goddess_descent:Object.freeze({id:'goddess_descent',aspect:'21:9',durationSec:12,shots:Object.freeze([
    Object.freeze({id:'bonfire',from:0,to:4,action:'village plaza bonfire at dusk, embers rise, silence falls'}),
    Object.freeze({id:'descent',from:4,to:8,action:'moonlight beam, platinum long hair goddess descends with halo'}),
    Object.freeze({id:'line',from:8,to:12,action:'gentle smile to camera, hand extended, golden afterglow'})]),
    music:Object.freeze({style:'luxurious harp orchestra',cue:'harp arpeggio, warm strings'}),
    sfx:Object.freeze(['bonfire crackle','soft wind']),
    dialogue:Object.freeze([Object.freeze({at:8.5,lang:'en',voice:'elegant mysterious goddess',text:'Brave hero, light the lantern.',subtitleKo:'용사여, 등불을 밝혀라'})])}),
  opening_trailer:Object.freeze({id:'opening_trailer',aspect:'21:9',durationSec:41,shots:Object.freeze([
    Object.freeze({id:'empty_throne',from:0,to:8,action:'empty throne and crown, king vanished'}),
    Object.freeze({id:'heirloom',from:8,to:16,action:'hero grips father sword in cottage'}),
    Object.freeze({id:'pilgrims',from:16,to:28,action:'lantern princess, goddess, four pilgrims journey'}),
    Object.freeze({id:'siege_title',from:28,to:41,action:'siege, lord oath, DARK SALT title'})]),
    music:Object.freeze({style:'grand orchestral trailer',cue:'choir and brass climax'}),
    sfx:Object.freeze(['wind','bells']),dialogue:Object.freeze([])})
}));
export const VIDEO_TEMPLATES=TEMPLATES;

// 자막 폰트 계약 (초코 폰트 통일): 렌더러는 이 값만 사용, 임의 폰트/색/그림자 금지
export const SUBTITLE_FONT=Object.freeze({
  family:'Noto Serif KR',
  fallbacks:Object.freeze(['Gowun Batang','AppleMyungjo','serif']),
  fontFamily:"'Noto Serif KR','Gowun Batang','AppleMyungjo',serif",
  weightMin:500,weightMax:600,
  letterSpacingMinEm:0.04,letterSpacingMaxEm:0.08,letterSpacingEm:0.06,
  color:'#f2e6cf',accentColor:'#e8cfa0',
  textShadow:'0 2px 10px rgba(0,0,0,0.85)'});

const ALLOWED_KEYS=new Set(['templateId','halo','darkAura']);
// 입력은 own data descriptor인 세 키만 null-prototype 스냅샷으로 복사한다.
// 그 외 키(문자열/symbol/__proto__/toString 등), getter, 상속값은 전부 거부.
// Proxy trap(getPrototypeOf/ownKeys/getOwnPropertyDescriptor)이 던지면 fail-closed.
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
    return Object.freeze({ok:true,moduleId:MODULE_ID,version:MODULE_VERSION,templateId:t.id,aspect:t.aspect,
      durationSec:t.durationSec,shots:t.shots,music:t.music,sfx:t.sfx,dialogue:t.dialogue,subtitles:Object.freeze(subs),
      subtitleFont:SUBTITLE_FONT,
      fx:Object.freeze({halo,darkAura:aura,grandeur:'grand-luxurious'}),
      renderRequired:true,verified:false,applied:false,
      note:'plan only: actual video render, host wiring and merge are separate'});
  }catch{ return fail('invalid-input'); }
}
export function listTemplates(){return Object.freeze(Object.keys(TEMPLATES));}
