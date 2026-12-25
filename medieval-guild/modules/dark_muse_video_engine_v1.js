// 다크뮤즈 영상엔진 v4.3.0 — 순수 로직 컷신 계획 모듈 (렌더/업로드/본편 배선 없음)
export const MODULE_ID='dark_muse_video_engine_v1';
export const MODULE_VERSION='4.3.0';
export const BLOCK_META=Object.freeze({id:MODULE_ID,version:MODULE_VERSION,kind:'pure',deps:Object.freeze([])});

const TEMPLATES=Object.freeze({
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
});
export const VIDEO_TEMPLATES=TEMPLATES;

function snap(v,depth=0){
  if(depth>6) return undefined;
  if(v===null||typeof v==='number'||typeof v==='boolean') return v;
  if(typeof v==='string') return v.length<=500?v:undefined;
  if(Array.isArray(v)){
    if(Object.getPrototypeOf(v)!==Array.prototype) return undefined;
    const d=Object.getOwnPropertyDescriptors(v);
    for(const k of Object.keys(d)){ if(k==='length')continue; if(!/^\d+$/.test(k)||!('value'in d[k])) return undefined; }
    if(Object.keys(d).length-1!==v.length) return undefined;
    const out=[]; for(let i=0;i<v.length;i++){const s=snap(d[String(i)].value,depth+1); if(s===undefined&&d[String(i)].value!==undefined)return undefined; out.push(s);} return out;
  }
  if(typeof v==='object'){
    const p=Object.getPrototypeOf(v); if(p!==Object.prototype&&p!==null) return undefined;
    const d=Object.getOwnPropertyDescriptors(v); const out={};
    for(const k of Object.keys(d)){ if(!('value'in d[k])) return undefined; const s=snap(d[k].value,depth+1); if(s===undefined&&d[k].value!==undefined)return undefined; out[k]=s; }
    return out;
  }
  return undefined;
}
const fail=r=>Object.freeze({ok:false,reason:r,verified:false,applied:false});

export function planCutscene(input){
  const s=snap(input); if(!s||typeof s!=='object'||Array.isArray(s)) return fail('invalid-input');
  const t=TEMPLATES[s.templateId]; if(!t) return fail('unknown-template');
  const halo=s.halo===undefined?(s.templateId==='goddess_descent'):s.halo;
  const aura=s.darkAura===undefined?(s.templateId==='father_flashback'):s.darkAura;
  if(typeof halo!=='boolean'||typeof aura!=='boolean') return fail('invalid-fx');
  const subs=t.dialogue.map(d=>Object.freeze({from:d.at,to:Math.min(t.durationSec,d.at+3),text:d.subtitleKo,lang:'ko'}));
  return Object.freeze({ok:true,moduleId:MODULE_ID,version:MODULE_VERSION,templateId:t.id,aspect:t.aspect,
    durationSec:t.durationSec,shots:t.shots,music:t.music,sfx:t.sfx,dialogue:t.dialogue,subtitles:Object.freeze(subs),
    fx:Object.freeze({halo,darkAura:aura,grandeur:'grand-luxurious'}),
    renderRequired:true,verified:false,applied:false,
    note:'plan only: actual video render, host wiring and merge are separate'});
}
export function listTemplates(){return Object.freeze(Object.keys(TEMPLATES));}
