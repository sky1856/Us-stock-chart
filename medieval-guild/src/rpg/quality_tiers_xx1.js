// XX1: 자동 FPS 방어용 모바일 품질 3단계 예산 프리셋 (순수 데이터/리졸버)
// 숫자 = 테스트 가설. 실제 FPS/렌더/실기기 미검증.
export const VERIFICATION_LEVELS = Object.freeze({
  data: 'module-qa-only',
  integration: 'not-verified',
  device: 'not-verified',
});
export const TIER_IDS = Object.freeze(['high', 'medium', 'low']);
const TIER_SET = new Set(TIER_IDS);
const RANK = { low: 0, medium: 1, high: 2 };
// 단조 감소해야 하는 예산 축
export const BUDGET_AXES = Object.freeze([
  'pixelRatioCap','targetFps','shadowMapSize','maxDrawCalls','maxTris',
  'maxParticles','maxTextureSize','anisotropy','vegetationDensity','effectScale',
]);
const CAPS = {
  pixelRatioCap: 3, targetFps: 120, shadowMapSize: 4096, maxDrawCalls: 2000,
  maxTris: 5000000, maxParticles: 20000, maxTextureSize: 4096,
  anisotropy: 16, vegetationDensity: 1, effectScale: 1,
};
const PRESET_KEYS = new Set(['id','labelKo',...BUDGET_AXES,'shadows','postFx','godRays','bloom']);
export const QUALITY_TIERS = Object.freeze([
  Object.freeze({ id:'high', labelKo:'높음', pixelRatioCap:2, targetFps:60, shadowMapSize:2048,
    maxDrawCalls:600, maxTris:1500000, maxParticles:6000, maxTextureSize:2048,
    anisotropy:8, vegetationDensity:1, effectScale:1,
    shadows:true, postFx:true, godRays:true, bloom:true }),
  Object.freeze({ id:'medium', labelKo:'보통', pixelRatioCap:1.5, targetFps:45, shadowMapSize:1024,
    maxDrawCalls:400, maxTris:900000, maxParticles:3000, maxTextureSize:1024,
    anisotropy:4, vegetationDensity:0.6, effectScale:0.7,
    shadows:true, postFx:true, godRays:false, bloom:true }),
  Object.freeze({ id:'low', labelKo:'낮음', pixelRatioCap:1, targetFps:30, shadowMapSize:512,
    maxDrawCalls:250, maxTris:450000, maxParticles:1200, maxTextureSize:512,
    anisotropy:1, vegetationDensity:0.3, effectScale:0.4,
    shadows:false, postFx:false, godRays:false, bloom:false }),
]);
// FPS 방어 규칙: 하향은 빠르게, 상향은 지속 확인 후에만 (히스테리시스)
export const FPS_DEFENSE = Object.freeze({
  downgradeToLowBelow: 24,
  downgradeToMediumBelow: 40,
  upgradeToMediumAtLeast: 38,
  upgradeToHighAtLeast: 55,
  upgradeSustainSamples: 5,
  cooldownMs: 4000,
});
function snapshot(v){
  if(v===null||typeof v!=='object'||Array.isArray(v)) return null;
  const proto=Object.getPrototypeOf(v);
  if(proto!==Object.prototype&&proto!==null) return null;
  const out={};
  for(const k of Object.keys(v)){
    const d=Object.getOwnPropertyDescriptor(v,k);
    if(!d||!('value' in d)) return null; // getter 미실행 거부
    out[k]=d.value;
  }
  return out;
}
function denseArray(v){
  if(!Array.isArray(v)) return null;
  for(let i=0;i<v.length;i++){ if(!(i in v)) return null;
    const d=Object.getOwnPropertyDescriptor(v,String(i));
    if(!d||!('value' in d)) return null; }
  return v;
}
const isNum=(v)=>typeof v==='number'&&Number.isFinite(v);
export function validatePreset(input){
  const p=snapshot(input); const errors=[];
  if(!p) return {ok:false,errors:['preset:not-plain-object']};
  for(const k of Object.keys(p)) if(!PRESET_KEYS.has(k)) errors.push(`unknown-key:${k}`);
  if(typeof p.id!=='string'||!TIER_SET.has(p.id)) errors.push('id:unregistered-tier');
  if(typeof p.labelKo!=='string'||!/^[가-힣]+$/.test(p.labelKo)) errors.push('labelKo:korean-only');
  for(const axis of BUDGET_AXES){
    if(!isNum(p[axis])||p[axis]<=0) errors.push(`${axis}:positive-finite-required`);
    else if(p[axis]>CAPS[axis]) errors.push(`${axis}:over-cap`);
  }
  if(isNum(p.shadowMapSize)&&(!Number.isInteger(p.shadowMapSize)||(p.shadowMapSize&(p.shadowMapSize-1))!==0))
    errors.push('shadowMapSize:power-of-two');
  if(isNum(p.maxTextureSize)&&(!Number.isInteger(p.maxTextureSize)||(p.maxTextureSize&(p.maxTextureSize-1))!==0))
    errors.push('maxTextureSize:power-of-two');
  for(const f of ['shadows','postFx','godRays','bloom'])
    if(typeof p[f]!=='boolean') errors.push(`${f}:boolean-required`);
  if(p.godRays===true&&p.postFx!==true) errors.push('godRays:requires-postFx');
  if(p.bloom===true&&p.postFx!==true) errors.push('bloom:requires-postFx');
  if(p.id==='low'&&(p.shadows||p.postFx)) errors.push('low:shadows-postFx-must-be-off');
  return {ok:errors.length===0,errors};
}
export function validateCatalog(input=QUALITY_TIERS){
  const arr=denseArray(input); const errors=[];
  if(!arr) return {ok:false,errors:['catalog:not-dense-array']};
  if(arr.length!==TIER_IDS.length) errors.push('catalog:exactly-3-tiers');
  const seen=new Set(); const byId={};
  for(const item of arr){
    const r=validatePreset(item); errors.push(...r.errors);
    const p=snapshot(item);
    if(p&&typeof p.id==='string'){
      if(seen.has(p.id)) errors.push(`duplicate:${p.id}`);
      seen.add(p.id); byId[p.id]=p;
    }
  }
  for(const id of TIER_IDS) if(!seen.has(id)) errors.push(`missing:${id}`);
  if(TIER_IDS.every(id=>byId[id])){
    for(const axis of BUDGET_AXES){
      if(!(byId.high[axis]>=byId.medium[axis]&&byId.medium[axis]>=byId.low[axis]))
        errors.push(`monotonic:${axis}`);
      if(!(byId.high[axis]>byId.low[axis])) errors.push(`strict-drop:${axis}`);
    }
  }
  return {ok:errors.length===0,errors};
}
export function getTier(id){
  if(typeof id!=='string'||!TIER_SET.has(id)) return null;
  return QUALITY_TIERS.find(t=>t.id===id)??null;
}
export function listTiers(){ return [...QUALITY_TIERS]; }
export function frameBudgetMs(tierId){
  const t=getTier(tierId); if(!t) return null;
  return 1000/t.targetFps;
}
// 현재 티어 + FPS 표본 → 다음 티어 계획. 하향 즉시, 상향은 지속 표본+쿨다운.
export function planTierTransition(input){
  const s=snapshot(input);
  if(!s||!TIER_SET.has(s.currentTier)) return {ok:false,errors:['currentTier:unregistered']};
  const samples=denseArray(s.fpsSamples);
  if(!samples||samples.length===0) return {ok:false,errors:['fpsSamples:non-empty-required']};
  for(const f of samples) if(!isNum(f)||f<0||f>1000) return {ok:false,errors:['fpsSamples:finite-0-1000']};
  const since=isNum(s.msSinceLastChange)?s.msSinceLastChange:0;
  if(s.msSinceLastChange!==undefined&&(!isNum(s.msSinceLastChange)||s.msSinceLastChange<0))
    return {ok:false,errors:['msSinceLastChange:non-negative']};
  const avg=samples.reduce((a,b)=>a+b,0)/samples.length;
  const min=Math.min(...samples);
  const cur=s.currentTier; let next=cur; let reason='hold';
  if(avg<FPS_DEFENSE.downgradeToLowBelow){ next='low'; reason='fps-critical'; }
  else if(avg<FPS_DEFENSE.downgradeToMediumBelow&&RANK[cur]>RANK.medium){ next='medium'; reason='fps-low'; }
  else if(RANK[cur]<RANK.high){
    const need=cur==='low'?FPS_DEFENSE.upgradeToMediumAtLeast:FPS_DEFENSE.upgradeToHighAtLeast;
    const sustained=samples.length>=FPS_DEFENSE.upgradeSustainSamples&&min>=need;
    if(sustained&&since>=FPS_DEFENSE.cooldownMs){
      next=cur==='low'?'medium':'high'; reason='fps-sustained-upgrade';
    } else if(avg>=need) reason='upgrade-pending-sustain-or-cooldown';
  }
  return {ok:true,currentTier:cur,nextTier:next,changed:next!==cur,reason,
    avgFps:avg,minFps:min,preset:getTier(next)};
}
// 기기 힌트 → 초기 티어. 불명확하면 medium (fail-safe, high 아님)
export function recommendInitialTier(input){
  const s=snapshot(input);
  if(!s) return {ok:true,tier:'medium',reason:'no-hints-default-medium'};
  for(const k of ['devicePixelRatio','hardwareConcurrency','deviceMemoryGB'])
    if(s[k]!==undefined&&(!isNum(s[k])||s[k]<=0||s[k]>1024))
      return {ok:false,errors:[`${k}:invalid`]};
  if(s.isMobile!==undefined&&typeof s.isMobile!=='boolean')
    return {ok:false,errors:['isMobile:boolean-required']};
  const cores=s.hardwareConcurrency??0, mem=s.deviceMemoryGB??0;
  if(cores>=8&&mem>=6) return {ok:true,tier:'high',reason:'strong-device'};
  if((cores>0&&cores<=4)||(mem>0&&mem<=2)) return {ok:true,tier:'low',reason:'weak-device'};
  return {ok:true,tier:'medium',reason:'default-medium'};
}
// 프레임 카운트 vs 티어 예산
export function planFrameBudget(tierId, countsInput){
  const t=getTier(tierId);
  if(!t) return {ok:false,errors:['tier:unregistered']};
  const c=snapshot(countsInput);
  if(!c) return {ok:false,errors:['counts:not-plain-object']};
  const map={drawCalls:'maxDrawCalls',tris:'maxTris',particles:'maxParticles'};
  const over=[];
  for(const [k,axis] of Object.entries(map)){
    if(c[k]===undefined) continue;
    if(!isNum(c[k])||c[k]<0) return {ok:false,errors:[`${k}:non-negative-finite`]};
    if(c[k]>t[axis]) over.push({axis:k,count:c[k],budget:t[axis]});
  }
  return {ok:true,tier:tierId,withinBudget:over.length===0,over,
    suggestedTier:over.length?(tierId==='high'?'medium':tierId==='medium'?'low':'low'):tierId};
}
