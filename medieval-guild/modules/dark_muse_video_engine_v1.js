// 다크뮤즈 영상엔진 v4.7.0 — 순수 로직 컷신 계획 모듈 (렌더/업로드/본편 배선 없음)
// v4.7.0 보완 패치(닷 HOLD 8070798549): 승인 master canonical asset exact tuple
//   lookup(lookupCanonicalMasterAsset)과 durationSec strict 검사
//   (isStrictPositiveDurationSec: 문자열/NaN/Infinity/0 이하 거부 — NaN 비교
//   우회 차단)를 추가한다. 구조적 바인딩만으로 게임 완료를 주장할 수 없으며
//   호스트 권위(host authority) 확인은 #776 어댑터 몫이다. 버전은 4.7.0 유지.
// v4.7.0 보완 패치(닷 8068973139+8069001038 #759 부분): #776 exact 4.7.0 통합을 깨지 않기 위해
//   MODULE_VERSION은 4.7.0으로 유지한다(버전 인상 금지). 마이그레이션 행렬/캐시 exact 키/
//   렌더잡 canonical tuple/기기·배선 증거 바인딩 강화. 권위 증거 없이는 release-ready 금지,
//   verified/applied/hostEvidenceComplete=false 유지.
// v4.7.0: 모듈 100% 계약(호스트 전용 3종 계약·증빙 검증 포함, 실제 실행/기기/배선 증거 별도)
// v4.6.0: 모듈 90% 레이어(렌더잡/프레임검수/자막레이아웃/오디오타임라인/매니페스트/프리로드/폴백/캐시/보안/마이그레이션/커버리지)
// v4.5.0: 제작 계획 레이어(샷리스트/색보정/라우드니스/포스터/현지화)
// v4.4.1: 닷 잔여 3건 — 큐 정본 순서(오프닝→회상→여신)+장면 트리거, tier 영수증 매핑, FSM/fade 단일 계약
// v4.4.0: 상용화 게이트/접근성/오류복구/텔레메트리/호환 (v4.3.4 인코딩 래더 포함)
export const MODULE_ID='dark_muse_video_engine_v1';
export const MODULE_VERSION='4.7.0';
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

// 승인 마스터 실측 길이: 계획 템플릿(durationSec/effectiveDurationSec)과 별개다.
// 마스터 길이를 템플릿 계획값으로 덮어쓰거나 그 반대로 취급하지 않는다.
export const APPROVED_MASTERS=Object.freeze([
  Object.freeze({templateId:'father_flashback',durationSec:20.02,source:'approved-master',
    planDurationSec:TEMPLATES.father_flashback.durationSec}),
  Object.freeze({templateId:'goddess_descent',durationSec:13.5,source:'approved-master',
    planDurationSec:TEMPLATES.goddess_descent.durationSec})]);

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

// ---- v4.3.3 실사용 계획 레이어 ----
function snapshotKeys(input,allowed,required){
  try{
    if(input===null||typeof input!=='object'||Array.isArray(input)) return null;
    const proto=Object.getPrototypeOf(input);
    if(proto!==Object.prototype&&proto!==null) return null;
    const d=Object.getOwnPropertyDescriptors(input),keys=Reflect.ownKeys(d);
    if(keys.length===0||keys.length>allowed.size) return null;
    const out=Object.create(null);
    for(const k of keys){ if(typeof k!=='string'||!allowed.has(k)) return null;
      const desc=d[k]; if(!desc||!('value' in desc)) return null; out[k]=desc.value; }
    for(const r of required) if(!Object.hasOwn(out,r)) return null;
    return out;
  }catch{ return null; }
}
const finite=(v,lo,hi)=>typeof v==='number'&&Number.isFinite(v)&&v>=lo&&v<=hi;
const ts=sec=>{const m=Math.floor(sec/60),s2=(sec-m*60).toFixed(3).padStart(6,'0');return '00:'+String(m).padStart(2,'0')+':'+s2;};

// 렌더 도구용 프롬프트: 템플릿에서만 생성 (외부 텍스트 주입 금지)
export function buildRenderPrompt(input){
  const plan=planCutscene(input); if(!plan.ok) return plan;
  const shots=plan.shots.map(s=>s.from+'-'+s.to+'s: '+s.action).join('; ');
  const fx=[plan.fx.halo?'golden halo':'',plan.fx.darkAura?'dark aura, red glowing eyes':''].filter(Boolean).join(', ');
  const prompt=[plan.aspect+' cinematic, grand luxurious dark fantasy, single continuous take.',
    plan.environment.setting+'. Houses: '+plan.environment.houses+'; roofs: '+plan.environment.roofs+'; windows: '+plan.environment.windows+'.',
    'Forbidden: '+MEDIEVAL_ENVIRONMENT.forbidden.join(', ')+'.',
    'Shots: '+shots+'.',fx?('FX: '+fx+'.'):'',
    'Music: '+plan.music.style+' ('+plan.music.cue+'). SFX: '+plan.sfx.join(', ')+'.',
    plan.dialogue.length?('Dialogue ('+plan.dialogue[0].voice+'): "'+plan.dialogue[0].text+'"'):'No dialogue.',
    'Ending: hold '+plan.ending.holdSec+'s, fade '+plan.ending.fadeSec+'s to '+plan.ending.fadeTo+', music fade '+plan.ending.musicFadeSec+'s. No hard cut.',
    'No text, logo or UI in frame. Subtitles added separately in '+SUBTITLE_FONT.family+'.'].filter(Boolean).join(' ');
  return Object.freeze({ok:true,version:MODULE_VERSION,templateId:plan.templateId,prompt,
    negativePrompt:MEDIEVAL_ENVIRONMENT.forbidden.join(', ')+', cartoon, low quality, watermark',
    effectiveDurationSec:plan.effectiveDurationSec,verified:false,applied:false});
}
// 자막 트랙 계획 (WebVTT 본문 생성, 폰트는 호스트 CSS 계약)
export function planSubtitleTrack(input){
  const plan=planCutscene(input); if(!plan.ok) return plan;
  const cues=plan.subtitles.map(c=>Object.freeze({from:c.from,to:c.to,text:c.text,lang:c.lang}));
  const vtt='WEBVTT\n\n'+cues.map(c=>ts(c.from)+' --> '+ts(c.to)+'\n'+c.text).join('\n\n')+(cues.length?'\n':'');
  return Object.freeze({ok:true,version:MODULE_VERSION,templateId:plan.templateId,cues:Object.freeze(cues),
    webvtt:vtt,font:SUBTITLE_FONT,verified:false,applied:false});
}
// 오디오 믹스 계획: 대사 구간 음악 덕킹, 엔딩 페이드
export function planAudioMix(input){
  const plan=planCutscene(input); if(!plan.ok) return plan;
  const duck=plan.dialogue.map(d=>Object.freeze({from:Math.max(0,d.at-0.3),to:Math.min(plan.durationSec,d.at+3.3),musicGainDb:-8}));
  return Object.freeze({ok:true,version:MODULE_VERSION,templateId:plan.templateId,
    music:Object.freeze({style:plan.music.style,cue:plan.music.cue,gainDb:-14,
      fadeOutFromSec:plan.durationSec+plan.ending.holdSec,fadeOutSec:plan.ending.musicFadeSec}),
    dialogue:Object.freeze(plan.dialogue.map(d=>Object.freeze({at:d.at,lang:d.lang,voice:d.voice,gainDb:-6}))),
    sfx:Object.freeze(plan.sfx.map(name=>Object.freeze({name,gainDb:-18}))),
    ducking:Object.freeze(duck),verified:false,applied:false});
}
// 호스트 재생 FSM 계약: 순수 전이만, 실제 video 엘리먼트는 호스트
export const PLAYBACK_STATES=Object.freeze(['idle','loading','playing','paused','skipped','ended','error']);
// FSM/fade 단일 정본 계약: #764 cutscene_playback_fsm_v1 등 중복 FSM은 이 값을 따른다.
// 여신 엔딩 fade 3초가 정본이므로 MAX_FADE_MS=3000 (#764의 2000은 이 값으로 정렬 필요).
export const MAX_FADE_MS=3000;
export const PLAYBACK_CONTRACT=Object.freeze({
  states:PLAYBACK_STATES,maxFadeMs:MAX_FADE_MS,
  skippableStates:Object.freeze(['loading','playing','paused']),
  resetFromStates:Object.freeze(['loading','playing','paused','skipped','ended','error']),
  fadeMsByTemplate:Object.freeze(Object.fromEntries(Object.values(TEMPLATES).map(t=>[t.id,Math.round(t.ending.fadeSec*1000)]))),
  holdMsByTemplate:Object.freeze(Object.fromEntries(Object.values(TEMPLATES).map(t=>[t.id,Math.round(t.ending.holdSec*1000)])))});
const TRANSITIONS=Object.freeze({idle:Object.freeze(['loading','error']),
  loading:Object.freeze(['playing','error','skipped','idle']),
  playing:Object.freeze(['paused','skipped','ended','error','idle']),
  paused:Object.freeze(['playing','skipped','error','idle']),
  skipped:Object.freeze(['idle']),ended:Object.freeze(['idle']),error:Object.freeze(['idle','loading'])});
export function planPlayback(input){
  const s=snapshotKeys(input,new Set(['templateId','state','event']),['templateId','state','event']);
  if(!s) return fail('invalid-input');
  const plan=planCutscene({templateId:s.templateId}); if(!plan.ok) return plan;
  if(!PLAYBACK_STATES.includes(s.state)) return fail('unknown-state');
  const map={load:'loading',play:'playing',pause:'paused',skip:'skipped',end:'ended',fail:'error',reset:'idle'};
  if(typeof s.event!=='string'||!Object.hasOwn(map,s.event)) return fail('unknown-event');
  const next=map[s.event];
  if(!TRANSITIONS[s.state].includes(next)) return fail('invalid-transition');
  // skippable은 전이 후 상태 기준: idle->loading 결과도 스킵 가능해야 한다.
  return Object.freeze({ok:true,version:MODULE_VERSION,templateId:plan.templateId,from:s.state,to:next,
    hostHook:plan.hostHook,skippable:PLAYBACK_CONTRACT.skippableStates.includes(next),
    fadeMs:PLAYBACK_CONTRACT.fadeMsByTemplate[plan.templateId],
    holdMs:PLAYBACK_CONTRACT.holdMsByTemplate[plan.templateId],maxFadeMs:MAX_FADE_MS,
    verified:false,applied:false,note:'transition plan only: host owns media element and save state'});
}
// 인코딩 tier 정본: planEncodeLadder와 영수증 검증이 같은 표를 쓴다.
export const ENCODE_TIERS=Object.freeze([
  Object.freeze({name:'mobile',width:1280,maxBitrateMbps:2.5}),
  Object.freeze({name:'standard',width:1680,maxBitrateMbps:4}),
  Object.freeze({name:'master',width:2560,maxBitrateMbps:8})]);
const tierHeight=width=>Math.round(width*9/21/2)*2;
const tierFileName=(templateId,tier)=>'muse-'+templateId.replaceAll('_','-')+'-'+tier+'-21x9.mp4';
// 전달 영수증 구조 검증: tier별 파일명/해상도/체크섬 매핑 (파일 실존은 호스트)
// tier를 생략하면 파일명에서 tier를 추론한다. tier/width/height를 주면 정본 표와 정확히 일치해야 한다.
// planDelivery의 기본 파일명(tier 표기 없음)은 'delivery' tier로 받는다.
export function validateDeliveryReceipt(input){
  const s=snapshotKeys(input,new Set(['templateId','fileName','checksum','frameSheet','aspect','durationSec','sizeBytes','tier','width','height']),
    ['templateId','fileName','checksum','frameSheet','aspect','durationSec','sizeBytes']);
  if(!s) return fail('invalid-input');
  const d=planDelivery({templateId:s.templateId}); if(!d.ok) return d;
  if(typeof s.fileName!=='string') return fail('filename-mismatch');
  let matched=null;
  if(s.fileName===d.fileName) matched={tier:'delivery',width:null,height:null};
  else for(const t of ENCODE_TIERS){ if(s.fileName===tierFileName(d.templateId,t.name)){
    matched={tier:t.name,width:t.width,height:tierHeight(t.width)}; break; } }
  if(!matched) return fail('filename-mismatch');
  if(Object.hasOwn(s,'tier')&&s.tier!==matched.tier) return fail('tier-mismatch');
  if(Object.hasOwn(s,'width')&&s.width!==matched.width) return fail('resolution-mismatch');
  if(Object.hasOwn(s,'height')&&s.height!==matched.height) return fail('resolution-mismatch');
  if(typeof s.checksum!=='string'||!/^[a-f0-9]{64}$/.test(s.checksum)) return fail('invalid-checksum');
  if(s.frameSheet!==true) return fail('framesheet-required');
  if(s.aspect!==d.aspect) return fail('aspect-mismatch');
  if(!finite(s.durationSec,d.effectiveDurationSec-1,d.effectiveDurationSec+1)) return fail('duration-mismatch');
  if(!Number.isSafeInteger(s.sizeBytes)||s.sizeBytes<=0||s.sizeBytes>64*1024*1024) return fail('invalid-size');
  return Object.freeze({ok:true,version:MODULE_VERSION,templateId:d.templateId,fileName:s.fileName,
    tier:matched.tier,width:matched.width,height:matched.height,checksum:s.checksum,
    hostHook:d.hostHook,structureValid:true,structureValidIsNotVerification:true,
    frameSheetVerified:false,checksumVerifiedAgainstBytes:false,fileHashVerified:false,
    authoritativeVerificationRequired:true,authoritativeVerifier:'#776',
    hostEvidenceComplete:false,verified:false,applied:false,
    note:'structure only: actual frame sheet and file hash require #776 authoritative verification against file bytes'});
}
// 모바일 예산 추정 (측정 아님): 비트레이트 상한/프리로드 정책
export function estimateMobileBudget(input){
  const s=snapshotKeys(input,new Set(['templateId','maxBitrateMbps']),['templateId']);
  if(!s) return fail('invalid-input');
  const plan=planCutscene({templateId:s.templateId}); if(!plan.ok) return plan;
  const mbps=Object.hasOwn(s,'maxBitrateMbps')?s.maxBitrateMbps:2.5;
  if(!finite(mbps,0.5,8)) return fail('invalid-bitrate');
  const estMB=Math.round(plan.effectiveDurationSec*mbps/8*10)/10;
  return Object.freeze({ok:true,version:MODULE_VERSION,templateId:plan.templateId,
    effectiveDurationSec:plan.effectiveDurationSec,maxBitrateMbps:mbps,estimatedSizeMB:estMB,
    preload:'metadata',autoplay:'muted-only-or-user-gesture',verified:false,applied:false,
    note:'estimate only: actual encode size and device playback unverified'});
}

// ---- v4.3.4 실사용 확장 ----
// 인코딩 래더: 모바일 우선 3단. 추정 크기만, 실제 인코딩은 호스트/초코.
export function planEncodeLadder(input){
  const s=snapshotKeys(input,new Set(['templateId']),['templateId']); if(!s) return fail('invalid-input');
  const plan=planCutscene({templateId:s.templateId}); if(!plan.ok) return plan;
  const tiers=ENCODE_TIERS.map(({name,width,maxBitrateMbps:mbps})=>Object.freeze({
    name,width,height:tierHeight(width),aspect:plan.aspect,maxBitrateMbps:mbps,
    estimatedSizeMB:Math.round(plan.effectiveDurationSec*mbps/8*10)/10,
    fileName:tierFileName(plan.templateId,name),
    receipt:Object.freeze({tier:name,fileName:tierFileName(plan.templateId,name),
      width,height:tierHeight(width),aspect:plan.aspect})}));
  return Object.freeze({ok:true,version:MODULE_VERSION,templateId:plan.templateId,tiers:Object.freeze(tiers),
    defaultTier:'mobile',codec:'h264',audio:'aac',verified:false,applied:false,
    note:'encode plan only: actual files and device playback unverified'});
}
// durationSec strict 검사: 문자열('bad'/'20.02')·NaN·Infinity·0 이하·객체는
// 전부 거부한다. Math.abs('bad'-20.02)=NaN이라 `> tolerance` 비교를 통과하는
// NaN 우회를 이 검사로 먼저 차단해야 한다(닷 HOLD 8070798549).
export function isStrictPositiveDurationSec(v){
  return typeof v==='number'&&Number.isFinite(v)&&v>0;
}
// 승인 master canonical asset exact tuple: template/tier/codec/container 조합마다
// assetId·파일명·해상도·길이가 하나로 정해진다. prefix만 맞는 가짜 assetId
// (예: father_flashback_fake)나 임의 durationMs는 canonical이 아니다.
// bytes/sha256은 실제 파일 값이라 tuple에 없으며 호스트 권위 검증 몫이다.
export const CANONICAL_CODEC_CONTAINERS=Object.freeze([
  Object.freeze({codec:'h264',container:'mp4'}),
  Object.freeze({codec:'vp9',container:'webm'}),
  Object.freeze({codec:'av1',container:'mp4'}),
  Object.freeze({codec:'av1',container:'webm'})]);
export function lookupCanonicalMasterAsset(input){
  const s=snapshotKeys(input,new Set(['templateId','tier','codec','container']),
    ['templateId','tier','codec','container']);
  if(!s) return fail('invalid-input');
  const master=APPROVED_MASTERS.find(m=>m.templateId===s.templateId);
  if(!master) return fail('no-approved-master');
  const tier=ENCODE_TIERS.find(t=>t.name===s.tier);
  if(!tier) return fail('unknown-tier');
  if(!CANONICAL_CODEC_CONTAINERS.some(c=>c.codec===s.codec&&c.container===s.container))
    return fail('non-canonical-codec-container');
  return Object.freeze({ok:true,version:MODULE_VERSION,templateId:master.templateId,
    assetId:master.templateId+'_'+tier.name+'_'+s.codec,
    tier:tier.name,codec:s.codec,container:s.container,
    fileName:tierFileName(master.templateId,tier.name).replace(/\.mp4$/,'.'+s.container),
    width:tier.width,height:tierHeight(tier.width),aspect:'21:9',
    durationSec:master.durationSec,durationMs:Math.round(master.durationSec*1000),
    masterDurationSec:master.durationSec,manifestVersion:'1.0.0',
    maxBitrateMbps:tier.maxBitrateMbps,
    canonicalTuple:JSON.stringify([master.templateId,tier.name,s.codec,s.container,
      master.templateId+'_'+tier.name+'_'+s.codec,master.durationSec]),
    hostAuthorityRequiredForGame:true,structureValidIsNotVerification:true,
    verified:false,applied:false,releaseReady:false,
    note:'canonical tuple only: file bytes/hash and game completion require host authority'});
}
export const CANONICAL_MASTER_ASSETS=Object.freeze(APPROVED_MASTERS.flatMap(m=>
  ENCODE_TIERS.flatMap(t=>CANONICAL_CODEC_CONTAINERS.map(c=>
    lookupCanonicalMasterAsset({templateId:m.templateId,tier:t.name,codec:c.codec,container:c.container})))));
// 호스트 <video> 계약: 속성/이벤트/자막 스타일만. DOM 생성·저장은 호스트.
export function planHostElement(input){
  const s=snapshotKeys(input,new Set(['templateId','reducedMotion']),['templateId']); if(!s) return fail('invalid-input');
  const plan=planCutscene({templateId:s.templateId}); if(!plan.ok) return plan;
  const rm=Object.hasOwn(s,'reducedMotion')?s.reducedMotion:false;
  if(typeof rm!=='boolean') return fail('invalid-reduced-motion');
  return Object.freeze({ok:true,version:MODULE_VERSION,templateId:plan.templateId,hostHook:plan.hostHook,
    attributes:Object.freeze({playsInline:true,preload:'metadata',controls:false,
      autoplay:false,muted:false,aspectRatio:'21 / 9'}),
    subtitleStyle:Object.freeze({fontFamily:SUBTITLE_FONT.fontFamily,fontWeight:600,
      letterSpacingEm:SUBTITLE_FONT.letterSpacingEm,color:SUBTITLE_FONT.color,textShadow:SUBTITLE_FONT.textShadow}),
    events:Object.freeze(['canplay','playing','pause','ended','error']),
    skip:Object.freeze({allowed:true,holdToSkipMs:600,marksSeenOnSkip:true}),
    reducedMotion:Object.freeze({enabled:rm,action:rm?'show-poster-and-subtitle-text':'play-video'}),
    verified:false,applied:false,note:'host contract only: no DOM, save or wiring performed'});
}
// 1회 재생 큐: 본 적 있는 컷신은 재큐잉 금지 (seen 목록은 호스트 저장값 스냅샷)
// P1: seen 배열은 descriptor 스냅샷만 읽는다. seen.length/seen[i]/이터레이션을 다시 읽으면
// Proxy get trap이 descriptor와 다른 값을 반환해 본 컷신이 재큐잉되는 TOCTOU가 생긴다.
// 큐 정본 순서: 오프닝 트레일러 -> 아버지 회상 -> 여신 강림.
// 순서가 곧 연속 재생이 아니다. 각 항목은 trigger 장면 조건이 성립할 때만 호스트가 실행한다.
export const QUEUE_ORDER=Object.freeze([
  Object.freeze({order:1,templateId:'opening_trailer',trigger:'game-start-title'}),
  Object.freeze({order:2,templateId:'father_flashback',trigger:'act1-cottage-chest-open'}),
  Object.freeze({order:3,templateId:'goddess_descent',trigger:'act1-village-plaza-first-arrival'})]);
export function planCutsceneQueue(input){
  const s=snapshotKeys(input,new Set(['seenTemplateIds']),['seenTemplateIds']); if(!s) return fail('invalid-input');
  const seen=s.seenTemplateIds;
  let seenIds;
  try{
    if(!Array.isArray(seen)) return fail('invalid-seen');
    const d=Object.getOwnPropertyDescriptors(seen);
    const lenDesc=d.length;
    if(!lenDesc||!('value' in lenDesc)||!Number.isSafeInteger(lenDesc.value)
      ||lenDesc.value<0||lenDesc.value>16) return fail('invalid-seen');
    const len=lenDesc.value,keys=Reflect.ownKeys(d);
    if(keys.length!==len+1) return fail('invalid-seen');
    seenIds=[];
    for(let i=0;i<len;i++){ const desc=d[String(i)];
      if(!desc||!('value' in desc)||typeof desc.value!=='string'||!Object.hasOwn(TEMPLATES,desc.value)) return fail('invalid-seen');
      seenIds.push(desc.value); }
    for(const k of keys){ if(k!=='length'&&!(typeof k==='string'&&/^(0|[1-9]\d*)$/.test(k)&&Number(k)<len)) return fail('invalid-seen'); }
  }catch{ return fail('invalid-seen'); }
  const seenSet=new Set(seenIds);
  if(seenSet.size!==seenIds.length) return fail('duplicate-seen');
  const queue=QUEUE_ORDER.filter(e=>!seenSet.has(e.templateId)).map(e=>Object.freeze({
    order:e.order,templateId:e.templateId,trigger:e.trigger,hostHook:TEMPLATES[e.templateId].hostHook,
    effectiveDurationSec:timelineCheck(TEMPLATES[e.templateId]).effectiveDurationSec}));
  return Object.freeze({ok:true,version:MODULE_VERSION,queue:Object.freeze(queue),
    seenCount:seenIds.length,verified:false,applied:false,
    note:'queue plan only: host runs each item only when its scene trigger fires, persists seen flags atomically with rewards'});
}

// ---- v4.4.0 상용화 게이트 레이어 (계획/검증 계약만, 실제 렌더·배선·기기 재생 별도) ----
// 출시 게이트: 증거 항목이 전부 구조적으로 갖춰져도 verified/applied는 false 유지.
// 실제 파일 바이트·체크섬 대조·기기 재생·권리 확인은 호스트/초코/닷 증거가 필요.
export const RELEASE_GATES=Object.freeze([
  'render-frames-checked','medieval-environment-checked','subtitle-font-checked',
  'audio-mix-checked','encode-ladder-produced','checksum-matched',
  'host-wiring-confirmed','device-playback-confirmed','rights-license-confirmed',
  'accessibility-checked']);
export function evaluateReleaseGate(input){
  const s=snapshotKeys(input,new Set(['templateId','evidence']),['templateId','evidence']);
  if(!s) return fail('invalid-input');
  const plan=planCutscene({templateId:s.templateId}); if(!plan.ok) return plan;
  const ev=s.evidence;
  try{
    if(ev===null||typeof ev!=='object'||Array.isArray(ev)) return fail('invalid-evidence');
    const proto=Object.getPrototypeOf(ev);
    if(proto!==Object.prototype&&proto!==null) return fail('invalid-evidence');
    const d=Object.getOwnPropertyDescriptors(ev),keys=Reflect.ownKeys(d);
    if(keys.length>RELEASE_GATES.length) return fail('invalid-evidence');
    const passed=[],missing=[];
    for(const k of keys){ if(typeof k!=='string'||!RELEASE_GATES.includes(k)) return fail('unknown-gate');
      const desc=d[k]; if(!desc||!('value' in desc)||typeof desc.value!=='boolean') return fail('invalid-evidence'); }
    for(const g of RELEASE_GATES){ const desc=d[g];
      if(desc&&desc.value===true) passed.push(g); else missing.push(g); }
    return Object.freeze({ok:true,version:MODULE_VERSION,templateId:plan.templateId,
      gatesTotal:RELEASE_GATES.length,gatesPassed:Object.freeze(passed),
      gatesMissing:Object.freeze(missing),structureComplete:missing.length===0,
      releaseReady:false,verified:false,applied:false,
      note:'gate structure only: release requires host evidence, DOT review and merge approval'});
  }catch{ return fail('invalid-evidence'); }
}
// 접근성 계획: 자막/모션/음량. 실제 렌더·기기 확인 별도.
export function planAccessibility(input){
  const s=snapshotKeys(input,new Set(['templateId','reducedMotion','captions']),['templateId']);
  if(!s) return fail('invalid-input');
  const plan=planCutscene({templateId:s.templateId}); if(!plan.ok) return plan;
  const rm=Object.hasOwn(s,'reducedMotion')?s.reducedMotion:false;
  const cap=Object.hasOwn(s,'captions')?s.captions:true;
  if(typeof rm!=='boolean'||typeof cap!=='boolean') return fail('invalid-accessibility');
  return Object.freeze({ok:true,version:MODULE_VERSION,templateId:plan.templateId,
    captions:Object.freeze({enabled:cap,lang:'ko',font:SUBTITLE_FONT,
      minCueSec:2.5,maxCharsPerLine:22}),
    reducedMotion:Object.freeze({enabled:rm,
      action:rm?'poster-plus-subtitle-text-no-autoplay':'play-with-skip'}),
    audio:Object.freeze({dialogueGainDb:-6,musicDuckDb:-8,peakCeilingDb:-1}),
    skip:Object.freeze({allowed:true,holdToSkipMs:600}),
    verified:false,applied:false,
    note:'accessibility plan only: device and assistive-tech checks separate'});
}
// 오류 분류/재시도 정책: 무한 재시도 금지, 승인 거부·429는 재시도 금지 계열로 분리.
export const ERROR_POLICY=Object.freeze({
  network:Object.freeze({retryable:true,maxAttempts:3,backoffSec:Object.freeze([1,3,9])}),
  decode:Object.freeze({retryable:false,maxAttempts:1,fallback:'poster-plus-subtitle-text'}),
  'not-found':Object.freeze({retryable:false,maxAttempts:1,fallback:'skip-cutscene'}),
  'rate-limited':Object.freeze({retryable:false,maxAttempts:1,fallback:'stop-and-report'}),
  'approval-denied':Object.freeze({retryable:false,maxAttempts:1,fallback:'stop-and-report'})});
export function planErrorRecovery(input){
  const s=snapshotKeys(input,new Set(['templateId','errorKind','attempt']),['templateId','errorKind','attempt']);
  if(!s) return fail('invalid-input');
  const plan=planCutscene({templateId:s.templateId}); if(!plan.ok) return plan;
  if(typeof s.errorKind!=='string'||!Object.hasOwn(ERROR_POLICY,s.errorKind)) return fail('unknown-error');
  if(!Number.isSafeInteger(s.attempt)||s.attempt<1||s.attempt>10) return fail('invalid-attempt');
  const p=ERROR_POLICY[s.errorKind];
  const retry=p.retryable&&s.attempt<p.maxAttempts;
  return Object.freeze({ok:true,version:MODULE_VERSION,templateId:plan.templateId,
    errorKind:s.errorKind,attempt:s.attempt,retry,
    backoffSec:retry?p.backoffSec[s.attempt-1]:0,
    fallback:retry?null:(p.fallback||'skip-cutscene'),
    verified:false,applied:false,
    note:'recovery plan only: host executes and persists seen state atomically'});
}
// 텔레메트리 스키마: 개인정보 금지, 집계 필드만.
export function planTelemetry(input){
  const s=snapshotKeys(input,new Set(['templateId','event']),['templateId','event']);
  if(!s) return fail('invalid-input');
  const plan=planCutscene({templateId:s.templateId}); if(!plan.ok) return plan;
  const events=['queued','started','skipped','ended','error'];
  if(typeof s.event!=='string'||!events.includes(s.event)) return fail('unknown-event');
  return Object.freeze({ok:true,version:MODULE_VERSION,templateId:plan.templateId,
    event:s.event,fields:Object.freeze(['templateId','event','version','tier','errorKind']),
    piiAllowed:false,retentionDays:90,verified:false,applied:false,
    note:'telemetry schema only: no collection performed'});
}
// 버전 호환: 호스트가 아는 메이저와 다르면 fail-closed.
export function checkHostCompat(input){
  const s=snapshotKeys(input,new Set(['hostMajor']),['hostMajor']);
  if(!s) return fail('invalid-input');
  if(!Number.isSafeInteger(s.hostMajor)||s.hostMajor<0||s.hostMajor>99) return fail('invalid-host-major');
  const major=Number(MODULE_VERSION.split('.')[0]);
  if(s.hostMajor!==major) return fail('incompatible-major');
  return Object.freeze({ok:true,version:MODULE_VERSION,hostMajor:s.hostMajor,
    compatible:true,verified:false,applied:false});
}

// ---- v4.6.0 제작 계획 레이어 (샷/색/음량/포스터/현지화, 전부 계획만) ----
// 카메라 샷리스트: 템플릿 샷에서만 파생. 실제 촬영/렌더 카메라 아님.
const CAMERA_BY_SHOT=Object.freeze(Object.assign(Object.create(null),{
  sword_in_chest:'slow push-in, medium close-up, chest centered',
  dark_aura:'locked-off, aura backlight, face half in shadow',
  leave:'slow dolly back, door frame foreground',
  bonfire:'wide locked-off, bonfire lower third',
  descent:'slow tilt up then settle, halo centered',
  line:'slow push-in to medium close-up, eye contact',
  empty_throne:'slow crane down to empty throne',
  heirloom:'over-shoulder push-in to sword grip',
  pilgrims:'lateral tracking wide, lantern leading',
  siege_title:'aerial pull-back to title card space'}));
export function planShotList(input){
  const plan=planCutscene(input); if(!plan.ok) return plan;
  const shots=plan.shots.map(s=>Object.freeze({id:s.id,from:s.from,to:s.to,
    durationSec:s.to-s.from,camera:CAMERA_BY_SHOT[s.id]||'locked-off wide',
    action:s.action,transition:'continuous-take'}));
  return Object.freeze({ok:true,version:MODULE_VERSION,templateId:plan.templateId,
    aspect:plan.aspect,shots:Object.freeze(shots),totalSec:plan.durationSec,
    verified:false,applied:false,note:'shot plan only: render camera unverified'});
}
// 색보정 계획: 템플릿별 룩. 실제 LUT 적용은 렌더 호스트.
const GRADE=Object.freeze(Object.assign(Object.create(null),{
  father_flashback:Object.freeze({look:'warm hearth amber to cold storm blue',contrast:1.08,saturation:0.92,halation:0.3}),
  goddess_descent:Object.freeze({look:'dusk teal shadows, golden halo highlights',contrast:1.05,saturation:1.0,halation:0.6}),
  opening_trailer:Object.freeze({look:'desaturated ash, ember accents',contrast:1.12,saturation:0.85,halation:0.4})}));
export function planColorGrade(input){
  const plan=planCutscene(input); if(!plan.ok) return plan;
  return Object.freeze({ok:true,version:MODULE_VERSION,templateId:plan.templateId,
    grade:GRADE[plan.templateId],skinToneProtect:true,subtitleSafeBottom:true,
    verified:false,applied:false,note:'grade plan only: no LUT applied'});
}
// 라우드니스 계획: 모바일 스피커 기준 목표치 (측정 아님)
export function planLoudness(input){
  const plan=planCutscene(input); if(!plan.ok) return plan;
  return Object.freeze({ok:true,version:MODULE_VERSION,templateId:plan.templateId,
    integratedLufs:-16,truePeakDb:-1,loudnessRangeLu:plan.dialogue.length?8:12,
    dialogueIntelligibility:plan.dialogue.length?'priority':'n/a',
    verified:false,applied:false,note:'loudness targets only: mix not measured'});
}
// 포스터/썸네일 계획: 대표 프레임 시점과 안전 영역
export function planPoster(input){
  const plan=planCutscene(input); if(!plan.ok) return plan;
  const mid=plan.shots[Math.floor(plan.shots.length/2)];
  return Object.freeze({ok:true,version:MODULE_VERSION,templateId:plan.templateId,
    frameAtSec:Math.round((mid.from+mid.to)/2*10)/10,shotId:mid.id,aspect:plan.aspect,
    safeArea:Object.freeze({titleBottomPct:18,subtitleBottomPct:12}),
    fileName:'muse-'+plan.templateId.replaceAll('_','-')+'-poster-21x9.jpg',
    verified:false,applied:false,note:'poster plan only: frame not extracted'});
}
// 현지화 계획: 대사 원문(en)과 자막(ko) 쌍 구조 검증. 번역 품질은 별도 검수.
export function planLocalization(input){
  const s=snapshotKeys(input,new Set(['templateId','subtitleLang']),['templateId']);
  if(!s) return fail('invalid-input');
  const plan=planCutscene({templateId:s.templateId}); if(!plan.ok) return plan;
  const lang=Object.hasOwn(s,'subtitleLang')?s.subtitleLang:'ko';
  if(lang!=='ko'&&lang!=='en') return fail('unknown-subtitle-lang');
  const pairs=plan.dialogue.map(d=>Object.freeze({at:d.at,voiceLang:d.lang,
    subtitleLang:lang,subtitleText:lang==='ko'?d.subtitleKo:d.text,font:SUBTITLE_FONT}));
  return Object.freeze({ok:true,version:MODULE_VERSION,templateId:plan.templateId,
    subtitleLang:lang,pairs:Object.freeze(pairs),maxCharsPerLine:22,
    verified:false,applied:false,note:'localization structure only: translation review separate'});
}

// ---- v4.6.0 모듈 90% 레이어 (계획/검증만, 실제 렌더·배선·기기 별도) ----
export const MODULE_COVERAGE=Object.freeze([
 'templates','timeline','subtitle-font','render-prompt','subtitle-track','audio-mix',
 'playback-fsm','encode-ladder','host-element','queue','release-gates','accessibility',
 'error-recovery','telemetry','shot-list','color-grade','loudness','poster','localization',
 'render-job','frame-check','subtitle-layout','audio-timeline','asset-manifest','preload',
 'fallback','integration-checklist','cache-policy','security-policy','version-migration']
 .map(id=>Object.freeze({id,implemented:true,hostOnly:false})).concat([
 Object.freeze({id:'actual-render',implemented:true,hostOnly:true,contractOnly:true}),
 Object.freeze({id:'device-playback',implemented:true,hostOnly:true,contractOnly:true}),
 Object.freeze({id:'host-wiring',implemented:true,hostOnly:true,contractOnly:true})]));
export function evaluateModuleCoverage(){
  const total=MODULE_COVERAGE.length;
  const done=MODULE_COVERAGE.filter(x=>x.implemented).length;
  return Object.freeze({ok:true,version:MODULE_VERSION,areasTotal:total,areasImplemented:done,
    modulePercent:Math.round(done/total*100),
    hostOnly:Object.freeze(MODULE_COVERAGE.filter(x=>x.hostOnly).map(x=>x.id)),
    contractOnly:Object.freeze(MODULE_COVERAGE.filter(x=>x.contractOnly).map(x=>x.id)),hostEvidenceComplete:false,commercialPercentNote:'module contracts 100%: actual render, device playback and host wiring evidence remain host-owned',
    verified:false,applied:false});
}
const hash8=str=>{let h=2166136261;for(const c of str){h^=c.codePointAt(0);h=Math.imul(h,16777619);}return (h>>>0).toString(16).padStart(8,'0');};
export function planRenderJob(input){
  const s=snapshotKeys(input,new Set(['templateId','tier','seed']),['templateId']); if(!s) return fail('invalid-input');
  const plan=planCutscene({templateId:s.templateId}); if(!plan.ok) return plan;
  const tier=Object.hasOwn(s,'tier')?s.tier:'mobile';
  if(!ENCODE_TIERS.some(t=>t.name===tier)) return fail('unknown-tier');
  const seed=Object.hasOwn(s,'seed')?s.seed:20261225;
  if(!Number.isSafeInteger(seed)||seed<0||seed>2147483647) return fail('invalid-seed');
  const jobId='job-'+plan.templateId+'-'+tier+'-'+hash8(plan.templateId+tier+seed+MODULE_VERSION);
  // 32-bit hash(jobId 접미사)는 표시용 라벨일 뿐 영수증 유일 권위가 아니다.
  // 권위는 원본 tuple 전체를 담은 canonicalTuple의 정확 일치다.
  const tupleFields=Object.freeze({moduleId:MODULE_ID,moduleVersion:MODULE_VERSION,
    templateId:plan.templateId,tier,seed});
  const canonicalTuple=JSON.stringify([MODULE_ID,MODULE_VERSION,plan.templateId,tier,seed]);
  return Object.freeze({ok:true,version:MODULE_VERSION,templateId:plan.templateId,jobId,tier,seed,
    tupleFields,canonicalTuple,receiptKey:canonicalTuple,receiptAuthority:'canonicalTuple',
    jobIdHashBits:32,jobIdIsAuthority:false,
    collisionPolicy:'32-bit jobId hash is a label only: receipts must match canonicalTuple exactly; a hash collision with a different tuple is a different job and must be rejected, never merged',
    stages:Object.freeze(['prompt','render','subtitle-burn-or-track','audio-mix','encode','frame-check','checksum']),
    idempotencyKey:canonicalTuple,maxAttempts:3,hostEvidenceComplete:false,verified:false,applied:false,
    note:'job plan only: no render executed'});
}
export function planFrameCheck(input){
  const plan=planCutscene(input); if(!plan.ok) return plan;
  const samples=plan.shots.flatMap(s=>[s.from+0.1,(s.from+s.to)/2,Math.max(s.from,s.to-0.1)])
    .map(sec=>Object.freeze({atSec:Math.round(sec*10)/10,checks:RENDER_QA}));
  return Object.freeze({ok:true,version:MODULE_VERSION,templateId:plan.templateId,
    samples:Object.freeze(samples),poster:planPoster({templateId:plan.templateId}),
    verified:false,applied:false,note:'frame sample plan only: frames not inspected'});
}
export function planSubtitleLayout(input){
  const s=snapshotKeys(input,new Set(['templateId','viewportWidth']),['templateId']); if(!s) return fail('invalid-input');
  const plan=planCutscene({templateId:s.templateId}); if(!plan.ok) return plan;
  const w=Object.hasOwn(s,'viewportWidth')?s.viewportWidth:390;
  if(!finite(w,240,3840)) return fail('invalid-viewport');
  const fontPx=w<600?15:w<1200?18:22;
  return Object.freeze({ok:true,version:MODULE_VERSION,templateId:plan.templateId,viewportWidth:w,
    font:SUBTITLE_FONT,fontPx,maxCharsPerLine:w<600?18:22,maxLines:2,
    safeBottomPct:8,background:'transparent-with-shadow',verified:false,applied:false});
}
export function planAudioTimeline(input){
  const plan=planCutscene(input); if(!plan.ok) return plan;
  const events=[Object.freeze({at:0,kind:'music-start',label:plan.music.style}),
    ...plan.sfx.map((name,i)=>Object.freeze({at:plan.shots[Math.min(i,plan.shots.length-1)].from,kind:'sfx',label:name})),
    ...plan.dialogue.map(d=>Object.freeze({at:d.at,kind:'dialogue',label:d.lang})),
    Object.freeze({at:plan.durationSec+plan.ending.holdSec,kind:'music-fade',label:'fade '+plan.ending.musicFadeSec+'s'})]
    .sort((a,b)=>a.at-b.at);
  return Object.freeze({ok:true,version:MODULE_VERSION,templateId:plan.templateId,
    events:Object.freeze(events),loudness:planLoudness({templateId:plan.templateId}),
    verified:false,applied:false});
}
export function validateAssetManifest(input){
  const s=snapshotKeys(input,new Set(['templateId','fileName','checksum','sizeBytes','width','height','durationSec']),
    ['templateId','fileName','checksum','sizeBytes','width','height','durationSec']);
  if(!s) return fail('invalid-input');
  const ladder=planEncodeLadder({templateId:s.templateId}); if(!ladder.ok) return ladder;
  const tier=ladder.tiers.find(t=>t.fileName===s.fileName);
  if(!tier) return fail('filename-mismatch');
  if(s.width!==tier.width||s.height!==tier.height) return fail('resolution-mismatch');
  const receipt=validateDeliveryReceipt({templateId:s.templateId,fileName:s.fileName,checksum:s.checksum,
    frameSheet:true,aspect:'21:9',durationSec:s.durationSec,sizeBytes:s.sizeBytes,tier:tier.name,width:s.width,height:s.height});
  if(!receipt.ok) return receipt;
  // frameSheet:true는 이 함수가 내부에서 자체 주입한 값이다. 따라서 structureValid는
  // 구조 검사 통과일 뿐 실제 프레임시트/파일 해시 검증이 아니다. 그 권위 검증은
  // #776이 실제 파일 바이트로 수행하며, 여기서 verified로 승격하지 않는다.
  return Object.freeze({ok:true,version:MODULE_VERSION,templateId:s.templateId,tier:tier.name,
    structureValid:true,structureValidIsNotVerification:true,
    frameSheetSource:'self-injected-internal',frameSheetVerified:false,
    checksumVerifiedAgainstBytes:false,fileHashVerified:false,
    authoritativeVerificationRequired:true,authoritativeVerifier:'#776',
    authorityVerification:Object.freeze({owner:'#776',frameSheet:'pending-authoritative-verification',
      fileHash:'pending-authoritative-verification'}),
    hostEvidenceComplete:false,verified:false,applied:false,
    note:'manifest structure only: frameSheet was self-injected; actual frame sheet and file hash require #776 authoritative verification'});
}
export function planPreload(input){
  const s=snapshotKeys(input,new Set(['templateId','network']),['templateId']); if(!s) return fail('invalid-input');
  const plan=planCutscene({templateId:s.templateId}); if(!plan.ok) return plan;
  const net=Object.hasOwn(s,'network')?s.network:'wifi';
  if(!['wifi','4g','3g','offline'].includes(net)) return fail('unknown-network');
  const policy={wifi:'auto-metadata', '4g':'metadata-only','3g':'poster-only',offline:'poster-plus-text'}[net];
  return Object.freeze({ok:true,version:MODULE_VERSION,templateId:plan.templateId,network:net,
    preload:policy,tier:net==='wifi'?'standard':'mobile',verified:false,applied:false});
}
export function planFallback(input){
  const s=snapshotKeys(input,new Set(['templateId','errorKind']),['templateId','errorKind']); if(!s) return fail('invalid-input');
  const rec=planErrorRecovery({templateId:s.templateId,errorKind:s.errorKind,attempt:1}); if(!rec.ok) return rec;
  return Object.freeze({ok:true,version:MODULE_VERSION,templateId:s.templateId,errorKind:s.errorKind,
    show:Object.freeze(['poster','subtitle-text','skip-button']),marksSeen:false,
    retry:rec.retry,verified:false,applied:false,note:'fallback plan only: host renders poster/text'});
}
export function planIntegrationChecklist(input){
  const plan=planCutscene(input); if(!plan.ok) return plan;
  return Object.freeze({ok:true,version:MODULE_VERSION,templateId:plan.templateId,hostHook:plan.hostHook,
    steps:Object.freeze(['import exact module version','bind hostHook trigger','mount video element per planHostElement',
      'persist seen flag atomically','verify checksum','device playback check','DOT review before merge']),
    verified:false,applied:false});
}
// 캐시 키: 기존 template+version 키(cacheKey)는 호환 유지. 런타임과 공유하는 exact 키는
// asset/codec/tier/hash가 전부 주어질 때만 exactCacheKey로 만든다(부분 입력으로 exact 주장 금지).
export function planCachePolicy(input){
  const s=snapshotKeys(input,new Set(['templateId','halo','darkAura','assetId','fileName','codec','tier','assetHash','checksum']),
    ['templateId']);
  if(!s) return fail('invalid-input');
  const plan=planCutscene({templateId:s.templateId,
    ...(Object.hasOwn(s,'halo')?{halo:s.halo}:{}),
    ...(Object.hasOwn(s,'darkAura')?{darkAura:s.darkAura}:{})});
  if(!plan.ok) return plan;
  const assetId=Object.hasOwn(s,'assetId')?s.assetId:(Object.hasOwn(s,'fileName')?s.fileName:null);
  const assetHash=Object.hasOwn(s,'assetHash')?s.assetHash:(Object.hasOwn(s,'checksum')?s.checksum:null);
  if(Object.hasOwn(s,'assetId')&&Object.hasOwn(s,'fileName')&&s.assetId!==s.fileName) return fail('asset-id-mismatch');
  if(Object.hasOwn(s,'assetHash')&&Object.hasOwn(s,'checksum')&&s.assetHash!==s.checksum) return fail('asset-hash-mismatch');
  if(assetId!==null&&(typeof assetId!=='string'||!/^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/.test(assetId))) return fail('invalid-asset-id');
  if(Object.hasOwn(s,'codec')&&(typeof s.codec!=='string'||!/^[a-z0-9][a-z0-9._-]{0,31}$/.test(s.codec))) return fail('invalid-codec');
  if(Object.hasOwn(s,'tier')&&![...ENCODE_TIERS.map(t=>t.name),'delivery'].includes(s.tier)) return fail('unknown-tier');
  if(assetHash!==null&&(typeof assetHash!=='string'||!/^[0-9a-f]{32,128}$/.test(assetHash))) return fail('invalid-asset-hash');
  const parts={moduleVersion:MODULE_VERSION,templateId:plan.templateId,
    assetId,codec:Object.hasOwn(s,'codec')?s.codec:null,
    tier:Object.hasOwn(s,'tier')?s.tier:null,assetHash};
  const missing=Object.freeze(['assetId','codec','tier','assetHash'].filter(k=>parts[k]===null));
  const exactCacheKey=missing.length===0
    ?['dark-muse-video',MODULE_VERSION,plan.templateId,parts.assetId,parts.codec,parts.tier,parts.assetHash].join(':')
    :null;
  return Object.freeze({ok:true,version:MODULE_VERSION,templateId:plan.templateId,
    cacheKey:'dark-muse-video-'+MODULE_VERSION+'-'+plan.templateId,
    exactCacheKey,runtimeCacheKey:exactCacheKey,exactKeyComplete:missing.length===0,
    missingExactKeyFields:missing,exactKeyParts:Object.freeze(parts),
    strategy:'cache-first-versioned',maxAgeDays:30,evictOnVersionChange:true,
    hostEvidenceComplete:false,verified:false,applied:false,
    note:'exactCacheKey is null until assetId, codec, tier and assetHash are all supplied'});
}
export function planSecurityPolicy(input){
  const plan=planCutscene(input); if(!plan.ok) return plan;
  return Object.freeze({ok:true,version:MODULE_VERSION,templateId:plan.templateId,
    allowedSources:Object.freeze(['self']),externalUrlsAllowed:false,
    csp:"media-src 'self'; img-src 'self' data:",piiAllowed:false,
    verified:false,applied:false});
}
// 마이그레이션은 명시적 호환 행렬에 있는 버전만 허용한다. 미래/미지원 버전(예: 4.999.999,
// 4.7.1)에서 4.7.0으로의 다운그레이드 가능을 주장하지 않는다.
export const VERSION_MIGRATION_MATRIX=Object.freeze(Object.fromEntries(
  ['4.3.0','4.3.1','4.3.3','4.3.4','4.4.0','4.4.1','4.5.0','4.6.0','4.7.0']
    .map(v=>[v,Object.freeze({fromVersion:v,toVersion:MODULE_VERSION,breaking:false,downgrade:false})])));
export function planVersionMigration(input){
  const s=snapshotKeys(input,new Set(['fromVersion']),['fromVersion']); if(!s) return fail('invalid-input');
  if(typeof s.fromVersion!=='string'||!Object.hasOwn(VERSION_MIGRATION_MATRIX,s.fromVersion))
    return fail('unsupported-version');
  const entry=VERSION_MIGRATION_MATRIX[s.fromVersion];
  return Object.freeze({ok:true,version:MODULE_VERSION,fromVersion:s.fromVersion,toVersion:MODULE_VERSION,
    breaking:entry.breaking,downgrade:false,
    supportedFromVersions:Object.freeze(Object.keys(VERSION_MIGRATION_MATRIX)),
    steps:Object.freeze(s.fromVersion===MODULE_VERSION
      ?['no-op: already at '+MODULE_VERSION,'re-validate receipts']
      :['keep seen flags','keep subtitle font contract','re-validate receipts']),
    hostEvidenceComplete:false,verified:false,applied:false});
}

// ---- v4.7.0 호스트 전용 3종 계약 (계약 100%, 실제 증거는 호스트 소유) ----
export const HOST_CONTRACTS=Object.freeze(['actual-render','device-playback','host-wiring']);
export function evaluateHostContracts(){
  return Object.freeze({ok:true,version:MODULE_VERSION,contracts:HOST_CONTRACTS,
    contractPercent:100,hostEvidenceComplete:false,verified:false,applied:false,
    note:'contracts complete only: no render executed, no device measured, no host wired by this module'});
}
export function planActualRenderContract(input){
  const job=planRenderJob(input); if(!job.ok) return job;
  const plan=planCutscene({templateId:job.templateId});
  const tier=ENCODE_TIERS.find(t=>t.name===job.tier);
  return Object.freeze({ok:true,version:MODULE_VERSION,contractId:'actual-render',templateId:job.templateId,
    jobId:job.jobId,idempotencyKey:job.idempotencyKey,tier:job.tier,
    canonicalTuple:job.canonicalTuple,receiptKey:job.receiptKey,receiptAuthority:'canonicalTuple',
    jobIdHashBits:32,jobIdIsAuthority:false,collisionPolicy:job.collisionPolicy,
    hostCallbacks:Object.freeze(['render','encode','checksum','frameSheet','deliver']),
    requiredEvidence:Object.freeze(['jobId','canonicalTuple','fileName','checksum','sizeBytes','width','height','durationSec','frameSheet']),
    expected:Object.freeze({fileName:tier.fileName,width:tier.width,height:tier.height,
      aspect:plan.aspect,effectiveDurationSec:plan.effectiveDurationSec,subtitleFont:SUBTITLE_FONT.family}),
    timeoutMs:900000,maxAttempts:job.maxAttempts,retryOn:Object.freeze(['transient','timeout']),
    neverRetryOn:Object.freeze(['approval-denied','rate-limited','rights-unconfirmed']),
    selfVerifyAllowed:false,hostEvidenceComplete:false,verified:false,applied:false,
    note:'render contract only: host executes and supplies evidence'});
}
export function validateRenderEvidence(input){
  const s=snapshotKeys(input,new Set(['templateId','tier','seed','jobId','canonicalTuple','fileName','checksum','sizeBytes','width','height','durationSec','frameSheet']),
    ['templateId','jobId','canonicalTuple','fileName','checksum','sizeBytes','width','height','durationSec','frameSheet']);
  if(!s) return fail('invalid-input');
  const c=planActualRenderContract({templateId:s.templateId,tier:Object.hasOwn(s,'tier')?s.tier:'mobile',
    ...(Object.hasOwn(s,'seed')?{seed:s.seed}:{})});
  if(!c.ok) return c;
  // 32-bit jobId 일치만으로는 부족하다: canonicalTuple 정확 일치가 영수증 권위다.
  if(s.canonicalTuple!==c.canonicalTuple) return fail('canonical-tuple-mismatch');
  if(s.jobId!==c.jobId) return fail('job-mismatch');
  if(s.fileName!==c.expected.fileName) return fail('filename-mismatch');
  if(s.width!==c.expected.width||s.height!==c.expected.height) return fail('resolution-mismatch');
  if(s.frameSheet!==true) return fail('framesheet-required');
  if(typeof s.checksum!=='string'||!/^[0-9a-f]{64}$/.test(s.checksum)) return fail('checksum-invalid');
  if(!Number.isSafeInteger(s.sizeBytes)||s.sizeBytes<=0||s.sizeBytes>200*1024*1024) return fail('size-invalid');
  if(!finite(s.durationSec,c.expected.effectiveDurationSec-1,c.expected.effectiveDurationSec+1)) return fail('duration-mismatch');
  return Object.freeze({ok:true,version:MODULE_VERSION,contractId:'actual-render',templateId:s.templateId,
    canonicalTuple:c.canonicalTuple,receiptAuthority:'canonicalTuple',jobIdHashBits:32,jobIdIsAuthority:false,
    structureValid:true,structureValidIsNotVerification:true,
    frameSheetVerified:false,checksumVerifiedAgainstBytes:false,fileHashVerified:false,
    authoritativeVerificationRequired:true,authoritativeVerifier:'#776',
    hostEvidenceComplete:false,verified:false,applied:false,
    note:'evidence structure only: bytes, frames and rights unverified; actual frame sheet/file hash require #776 authoritative verification'});
}
export function planDevicePlaybackContract(input){
  const s=snapshotKeys(input,new Set(['templateId','platform']),['templateId','platform']); if(!s) return fail('invalid-input');
  const plan=planCutscene({templateId:s.templateId}); if(!plan.ok) return plan;
  if(!['ios-safari','android-chrome','desktop'].includes(s.platform)) return fail('unknown-platform');
  return Object.freeze({ok:true,version:MODULE_VERSION,contractId:'device-playback',templateId:plan.templateId,
    platform:s.platform,events:Object.freeze(['play','playing','timeupdate','waiting','stalled','ended','error','visibilitychange','skip','cancel']),
    requiredEvidence:Object.freeze(['attemptId','buildSha','moduleVersion','tier','fileName','assetHash','device','os','browser','measuredDurationSec','fpsP50','fpsP95','droppedFrames','totalFrames','startupMs','stallCount','completed','subtitleVisible','aspectOk']),
    expectedDurationSec:(APPROVED_MASTERS.find(m=>m.templateId===plan.templateId)?.durationSec??plan.effectiveDurationSec),
    approvedMasterDurationSec:APPROVED_MASTERS.find(m=>m.templateId===plan.templateId)?.durationSec??null,
    planEffectiveDurationSec:plan.effectiveDurationSec,measurementScope:APPROVED_MASTERS.some(m=>m.templateId===plan.templateId)?'approved-master':'plan-template',
    budgets:Object.freeze({startupMsMin:1,startupMsMax:3000,stallCountMax:1,droppedFrameRatioMax:0.05,
      fpsP50Min:24,fpsP95Min:20,frameTimeP95MsMax:50,
      minMeasuredDurationRatio:0.9,minPresentedFps:20}),
    settleOnce:true,lateCallbackBlocked:true,hostEvidenceComplete:false,verified:false,applied:false,
    note:'device contract only: no device measured by this module'});
}
// 기기 증거는 exact 빌드(40-hex)/모듈 버전/asset(tier·파일명·해시)/attempt에 바인딩되고,
// 측정 구간이 실제 재생 길이를 덮으며 FPS·프레임타임·최소 프레임 수 기준을満た해야 한다.
// 기준 미달이면 ok:false + withinBudget:false (구조 통과로 예산 통과를 주장 금지).
export function validateDevicePlaybackEvidence(input){
  const s=snapshotKeys(input,new Set(['templateId','platform','attemptId','buildSha','moduleVersion','tier','fileName','assetHash','device','os','browser','measuredDurationSec','fpsP50','fpsP95','droppedFrames','totalFrames','startupMs','stallCount','completed','subtitleVisible','aspectOk']),
    ['templateId','platform','attemptId','buildSha','moduleVersion','tier','fileName','assetHash','device','os','browser','measuredDurationSec','fpsP50','fpsP95','droppedFrames','totalFrames','startupMs','stallCount','completed','subtitleVisible','aspectOk']);
  if(!s) return fail('invalid-input');
  const c=planDevicePlaybackContract({templateId:s.templateId,platform:s.platform}); if(!c.ok) return c;
  if(typeof s.attemptId!=='string'||!/^[A-Za-z0-9][A-Za-z0-9._-]{7,127}$/.test(s.attemptId)) return fail('attempt-id-invalid');
  if(typeof s.buildSha!=='string'||!/^[0-9a-f]{40}$/.test(s.buildSha)) return fail('build-sha-invalid');
  if(s.moduleVersion!==MODULE_VERSION) return fail('module-version-mismatch');
  const ladder=planEncodeLadder({templateId:s.templateId});
  const tier=ladder.tiers.find(t=>t.name===s.tier);
  if(!tier||s.fileName!==tier.fileName) return fail('asset-binding-mismatch');
  if(typeof s.assetHash!=='string'||!/^[0-9a-f]{64}$/.test(s.assetHash)) return fail('asset-hash-invalid');
  for(const k of ['device','os','browser']) if(typeof s[k]!=='string'||s[k].length===0||s[k].length>80) return fail('evidence-label-invalid');
  if(s.platform==='ios-safari'&&(!/ios/i.test(s.os)||!/safari/i.test(s.browser))) return fail('platform-label-mismatch');
  if(s.platform==='android-chrome'&&(!/android/i.test(s.os)||!/chrome/i.test(s.browser))) return fail('platform-label-mismatch');
  if(!finite(s.measuredDurationSec,0.001,3600)) return fail('measured-duration-invalid');
  if(!finite(s.fpsP50,0.001,240)||!finite(s.fpsP95,0.001,240)||s.fpsP95>s.fpsP50) return fail('fps-invalid');
  if(!Number.isSafeInteger(s.droppedFrames)||!Number.isSafeInteger(s.totalFrames)||s.droppedFrames<0||s.totalFrames<=0||s.droppedFrames>s.totalFrames) return fail('frames-invalid');
  if(!finite(s.startupMs,0,60000)||!Number.isSafeInteger(s.stallCount)||s.stallCount<0||s.stallCount>100) return fail('playback-metrics-invalid');
  for(const k of ['completed','subtitleVisible','aspectOk']) if(typeof s[k]!=='boolean') return fail('playback-flags-invalid');
  const b=c.budgets,expected=c.expectedDurationSec;
  const frameTimeP95Ms=1000/s.fpsP95;
  const minTotalFrames=Math.ceil(s.measuredDurationSec*b.minPresentedFps);
  const failures=[];
  if(s.measuredDurationSec<expected*b.minMeasuredDurationRatio) failures.push('measured-duration-too-short');
  if(s.measuredDurationSec>expected+10) failures.push('measured-duration-too-long');
  if(s.totalFrames<minTotalFrames) failures.push('total-frames-too-few');
  if(s.totalFrames>s.measuredDurationSec*240) failures.push('total-frames-inconsistent');
  if(s.fpsP50<b.fpsP50Min) failures.push('fps-p50-below-min');
  if(s.fpsP95<b.fpsP95Min||frameTimeP95Ms>b.frameTimeP95MsMax) failures.push('fps-p95-below-min');
  if(s.startupMs<b.startupMsMin||s.startupMs>b.startupMsMax) failures.push('startup-out-of-budget');
  if(s.stallCount>b.stallCountMax) failures.push('stall-count-over-budget');
  if(s.droppedFrames/s.totalFrames>b.droppedFrameRatioMax) failures.push('dropped-frame-ratio-over-budget');
  if(!s.completed) failures.push('not-completed');
  if(!s.subtitleVisible) failures.push('subtitle-not-visible');
  if(!s.aspectOk) failures.push('aspect-not-ok');
  const withinBudget=failures.length===0;
  return Object.freeze({ok:withinBudget,...(withinBudget?{}:{reason:'device-budget-not-met'}),
    version:MODULE_VERSION,contractId:'device-playback',templateId:s.templateId,
    platform:s.platform,attemptId:s.attemptId,buildSha:s.buildSha,moduleVersion:s.moduleVersion,
    tier:s.tier,fileName:s.fileName,assetHash:s.assetHash,
    measuredDurationSec:s.measuredDurationSec,expectedDurationSec:expected,approvedMasterDurationSec:c.approvedMasterDurationSec,planEffectiveDurationSec:c.planEffectiveDurationSec,measurementScope:c.measurementScope,
    frameTimeP95Ms:Math.round(frameTimeP95Ms*100)/100,minTotalFrames,
    structureValid:true,structureValidIsNotVerification:true,withinBudget,
    failures:Object.freeze(failures),hostEvidenceComplete:false,
    verified:false,applied:false,note:'evidence structure only: device authenticity unverified'});
}
export function planHostWiringContract(input){
  const s=snapshotKeys(input,new Set(['templateId','hostHook']),['templateId']); if(!s) return fail('invalid-input');
  const plan=planCutscene({templateId:s.templateId}); if(!plan.ok) return plan;
  if(Object.hasOwn(s,'hostHook')&&s.hostHook!==plan.hostHook) return fail('host-hook-mismatch');
  return Object.freeze({ok:true,version:MODULE_VERSION,contractId:'host-wiring',templateId:plan.templateId,
    hostHook:plan.hostHook,moduleVersion:MODULE_VERSION,
    lifecycle:Object.freeze(['bind-trigger','lock-input','mount','play','settle-once','persist-seen-atomically','restore-input','dispose']),
    ownership:Object.freeze({playbackOwners:1,listenerCleanup:true,timerCleanup:true,latePromiseBlocked:true}),
    requiredEvidence:Object.freeze(['attemptId','buildSha','hostHook','moduleVersion','triggerCount','settleCount','seenPersisted','inputRestored','cleanupDone','attemptLedger']),
    attemptLedgerEntry:Object.freeze(['attemptId','triggerCount','settleCount','finalState','seenPersisted','inputRestored','cleanupDone']),
    // 게임 완료(gameCompletion)는 구조적 바인딩/ended만으로 성립하지 않는다:
    // canonical tuple + 호스트 권위 + 실제 active wall time/연속 progress +
    // cleanupOk + seen persistence + host receipt가 전부 성공해야 한다.
    // 호스트 권위가 없으면 game 경로는 거부하고 preview로 분리한다.
    gameCompletionRequires:Object.freeze(['canonical-master-asset-tuple','host-authority-verify',
      'active-wall-time','continuous-progress','cleanup-ok','seen-persisted','host-receipt']),
    hostAuthorityRequiredForGame:true,previewSeparatedFromGame:true,
    hostEvidenceComplete:false,verified:false,applied:false,releaseReady:false,
    note:'wiring contract only: host connects and supplies evidence'});
}
// attempt 원장 스냅샷: descriptor만 읽는다(Proxy get trap/TOCTOU 차단, 큐 seen과 같은 방식).
function snapshotAttemptLedger(ledger){
  try{
    if(!Array.isArray(ledger)) return null;
    const d=Object.getOwnPropertyDescriptors(ledger),lenDesc=d.length;
    if(!lenDesc||!('value' in lenDesc)||!Number.isSafeInteger(lenDesc.value)
      ||lenDesc.value<1||lenDesc.value>16) return null;
    const len=lenDesc.value,keys=Reflect.ownKeys(d);
    if(keys.length!==len+1) return null;
    const allowed=new Set(['attemptId','triggerCount','settleCount','finalState','seenPersisted','inputRestored','cleanupDone']);
    const out=[];
    for(let i=0;i<len;i++){
      const desc=d[String(i)];
      if(!desc||!('value' in desc)) return null;
      const entry=snapshotKeys(desc.value,allowed,[...allowed]);
      if(!entry) return null;
      out.push(entry);
    }
    for(const k of keys){ if(k!=='length'&&!(typeof k==='string'&&/^(0|[1-9]\d*)$/.test(k)&&Number(k)<len)) return null; }
    return out;
  }catch{ return null; }
}
// 배선 증거는 attempt 단위 원장과 대조한다: 각 attempt trigger/settle 1:1, 합계가
// 원장 합과 일치, 해당 attempt가 disposed 상태로 정리 완료여야 한다.
// triggerCount=999/settleCount=1 같은 합계만으로는 통과할 수 없다.
export function validateHostWiringEvidence(input){
  const s=snapshotKeys(input,new Set(['templateId','attemptId','buildSha','hostHook','moduleVersion','triggerCount','settleCount','seenPersisted','inputRestored','cleanupDone','attemptLedger']),
    ['templateId','attemptId','buildSha','hostHook','moduleVersion','triggerCount','settleCount','seenPersisted','inputRestored','cleanupDone','attemptLedger']);
  if(!s) return fail('invalid-input');
  const c=planHostWiringContract({templateId:s.templateId,hostHook:s.hostHook}); if(!c.ok) return c;
  if(typeof s.attemptId!=='string'||!/^[A-Za-z0-9][A-Za-z0-9._-]{7,127}$/.test(s.attemptId)) return fail('attempt-id-invalid');
  if(typeof s.buildSha!=='string'||!/^[0-9a-f]{40}$/.test(s.buildSha)) return fail('build-sha-invalid');
  if(s.moduleVersion!==MODULE_VERSION) return fail('module-version-mismatch');
  for(const k of ['seenPersisted','inputRestored','cleanupDone']) if(s[k]!==true) return fail('wiring-evidence-incomplete');
  const ledger=snapshotAttemptLedger(s.attemptLedger);
  if(!ledger) return fail('attempt-ledger-invalid');
  const ids=new Set();
  let triggerSum=0,settleSum=0,current=null;
  for(const e of ledger){
    if(typeof e.attemptId!=='string'||!/^[A-Za-z0-9][A-Za-z0-9._-]{7,127}$/.test(e.attemptId)) return fail('attempt-ledger-invalid');
    if(ids.has(e.attemptId)) return fail('attempt-ledger-duplicate');
    ids.add(e.attemptId);
    if(e.triggerCount!==1||e.settleCount!==1) return fail('attempt-trigger-settle-not-1-to-1');
    if(e.finalState!=='disposed') return fail('attempt-not-disposed');
    for(const k of ['seenPersisted','inputRestored','cleanupDone']) if(e[k]!==true) return fail('attempt-cleanup-incomplete');
    triggerSum+=e.triggerCount; settleSum+=e.settleCount;
    if(e.attemptId===s.attemptId) current=e;
  }
  if(!current) return fail('attempt-not-in-ledger');
  if(s.triggerCount!==triggerSum||s.settleCount!==settleSum||s.triggerCount!==s.settleCount)
    return fail('trigger-settle-ledger-mismatch');
  return Object.freeze({ok:true,version:MODULE_VERSION,contractId:'host-wiring',templateId:s.templateId,
    attemptId:s.attemptId,attemptCount:ledger.length,triggerCount:s.triggerCount,settleCount:s.settleCount,
    structureValid:true,structureValidIsNotVerification:true,
    hostEvidenceComplete:false,verified:false,applied:false,
    note:'evidence structure only: self-reported ledger, live wiring unverified'});
}
