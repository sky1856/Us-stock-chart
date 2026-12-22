// 다크뮤즈엔진 v0.8.0 (v53) — 해커기술 접목 보안강화 (방어 전용)
// 공격 기법을 방어 설계로 뒤집는다: 퍼징, 프로토타입 오염, 리플레이, 타이밍 공격,
// 레이트리밋 우회, 경로 탈출, 권한 상승, 로그 변조, 봇/자동화 남용.
// 순수 함수, DOM/Math.random 없음. 실제 암호는 플랫폼 WebCrypto 사용을 계약으로 강제하고
// 여기서는 무결성 지문·상수시간 비교·정책 판정만 결정론적으로 제공한다.
export const ENGINE_VERSION='0.8.0';
export const VERIFICATION_LEVELS=Object.freeze(['module','integration','device']);
const BAD=new Set(['__proto__','constructor','prototype']);
function snap(v,d=0,seen=new WeakSet()){
  if(v===null||typeof v==='number'||typeof v==='string'||typeof v==='boolean')return{ok:true,value:v};
  if(typeof v!=='object'||d>8)return{ok:false,reason:'shape'};
  if(seen.has(v))return{ok:false,reason:'cycle'};seen.add(v);
  if(Array.isArray(v)){if(Object.keys(v).length!==v.length)return{ok:false,reason:'sparse'};
    const out=[];for(let i=0;i<v.length;i++){const r=snap(v[i],d+1,seen);if(!r.ok)return r;out.push(r.value);}seen.delete(v);return{ok:true,value:out};}
  const out={};
  for(const k of Object.getOwnPropertyNames(v)){
    if(BAD.has(k))return{ok:false,reason:'prototype-pollution'};
    const desc=Object.getOwnPropertyDescriptor(v,k);
    if(!desc||!('value'in desc))return{ok:false,reason:'accessor'};
    const r=snap(desc.value,d+1,seen);if(!r.ok)return r;out[k]=r.value;}
  seen.delete(v);return{ok:true,value:out};
}
export function safeSnapshot(v){const r=snap(v);return r.ok?{ok:true,value:Object.freeze(r.value)}:{ok:false,reason:r.reason};}
// FNV-1a 64bit (BigInt) 지문 — 무결성 탐지용, 암호 MAC 아님을 명시
export function fingerprint(str){
  if(typeof str!=='string'||str.length>100000)return null;
  let h=1469598103934665603n;const P=1099511628211n,M=(1n<<64n)-1n;
  for(let i=0;i<str.length;i++){h^=BigInt(str.charCodeAt(i));h=(h*P)&M;}
  return h.toString(16).padStart(16,'0');
}
export function canonical(v){const r=snap(v);if(!r.ok)return null;
  const enc=x=>Array.isArray(x)?'['+x.map(enc).join(',')+']':x&&typeof x==='object'?'{'+Object.keys(x).sort().map(k=>JSON.stringify(k)+':'+enc(x[k])).join(',')+'}':JSON.stringify(x);
  return enc(r.value);}
// 상수시간 비교 (길이 누출 최소화: 길이가 달라도 전체 순회)
export function timingSafeEqual(a,b){
  if(typeof a!=='string'||typeof b!=='string')return false;
  const n=Math.max(a.length,b.length,1);let diff=a.length^b.length;
  for(let i=0;i<n;i++)diff|=(a.charCodeAt(i%a.length||0)||0)^(b.charCodeAt(i%b.length||0)||0);
  return diff===0&&a.length===b.length;
}
// 서명 봉투: payload+nonce+expiry 지문. secret은 호출측 보관, 실제 배포는 WebCrypto HMAC 계약
export function sealEnvelope(payload,secret,nonce,expiresAt){
  if(typeof secret!=='string'||secret.length<16)return{ok:false,reason:'weak-secret'};
  if(typeof nonce!=='string'||!/^[A-Za-z0-9_-]{8,64}$/.test(nonce))return{ok:false,reason:'nonce-shape'};
  if(!Number.isSafeInteger(expiresAt))return{ok:false,reason:'expiry-shape'};
  const body=canonical(payload);if(body===null)return{ok:false,reason:'payload-shape'};
  return{ok:true,envelope:{payload,nonce,expiresAt,sig:fingerprint(secret+'|'+nonce+'|'+expiresAt+'|'+body)},cryptoContract:'webcrypto-hmac-sha256-required-in-production'};
}
export function openEnvelope(env,secret,now,usedNonces){
  const r=snap(env);if(!r.ok)return{ok:false,reason:r.reason};
  const e=r.value;
  if(!Number.isSafeInteger(now))return{ok:false,reason:'now-shape'};
  if(now>e.expiresAt)return{ok:false,reason:'expired'};
  if(!Array.isArray(usedNonces))return{ok:false,reason:'nonce-store-required'};
  if(usedNonces.includes(e.nonce))return{ok:false,reason:'replay'};
  const sealed=sealEnvelope(e.payload,secret,e.nonce,e.expiresAt);
  if(!sealed.ok)return sealed;
  if(!timingSafeEqual(sealed.envelope.sig,String(e.sig||'')))return{ok:false,reason:'tampered'};
  return{ok:true,payload:e.payload,nextUsedNonces:[...(Array.isArray(usedNonces)?usedNonces:[]),e.nonce].slice(-1000)};
}
// 토큰버킷 레이트리밋 + 지수 백오프 (브루트포스/자동화 남용 방어)
export function planRateLimit(state,now,policy){
  const p=Object.assign({capacity:10,refillPerSec:1,baseBackoffMs:1000,maxBackoffMs:60000},policy||{});
  if(!Number.isSafeInteger(now)||!(p.capacity>0))return{ok:false,reason:'shape'};
  const s=state&&typeof state==='object'?state:{tokens:p.capacity,last:now,fails:0,blockedUntil:0};
  if(now<s.blockedUntil)return{ok:true,allowed:false,retryAfterMs:s.blockedUntil-now,state:s};
  const tokens=Math.min(p.capacity,(s.tokens??p.capacity)+Math.max(0,now-(s.last??now))/1000*p.refillPerSec);
  if(tokens>=1)return{ok:true,allowed:true,state:{tokens:tokens-1,last:now,fails:0,blockedUntil:0}};
  const fails=(s.fails||0)+1,backoff=Math.min(p.maxBackoffMs,p.baseBackoffMs*2**(fails-1));
  return{ok:true,allowed:false,retryAfterMs:backoff,state:{tokens,last:now,fails,blockedUntil:now+backoff}};
}
// 경로 탈출/주입 차단
export function safePath(p,root){
  if(typeof p!=='string'||typeof root!=='string'||p.includes('\0'))return{ok:false,reason:'path-shape'};
  const norm=s=>s.replace(/\\/g,'/').split('/').filter(x=>x&&x!=='.');
  const parts=norm(p);
  if(parts.some(x=>x==='..'))return{ok:false,reason:'traversal'};
  if(/^[a-z][a-z0-9+.-]*:/i.test(p))return{ok:false,reason:'scheme'};
  const joined=norm(root).concat(parts).join('/');
  return{ok:true,path:joined};
}
export function escapeHtml(s){return typeof s!=='string'?null:s.replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));}
// 최소권한 능력 토큰: scope 부분집합만 허용, 만료 필수
export function checkCapability(token,required,now){
  const r=snap(token);if(!r.ok)return{ok:false,reason:r.reason};
  const t=r.value;
  if(!Array.isArray(t.scopes)||!Array.isArray(required))return{ok:false,reason:'scope-shape'};
  if(!Number.isSafeInteger(t.expiresAt)||now>t.expiresAt)return{ok:false,reason:'expired'};
  const missing=required.filter(s=>!t.scopes.includes(s));
  return missing.length?{ok:false,reason:'scope-missing',missing}:{ok:true};
}
// 감사 로그 해시체인: 한 줄이라도 고치면 이후 전부 불일치
export function appendAudit(log,event){
  const body=canonical(event);if(body===null||!Array.isArray(log))return{ok:false,reason:'shape'};
  const prev=log.length?log[log.length-1].hash:'genesis';
  const entry={event,prev,hash:fingerprint(prev+'|'+body)};
  return{ok:true,log:[...log,entry].slice(-1000),entry};
}
export function verifyAudit(log){
  if(!Array.isArray(log))return{ok:false,reason:'shape'};
  let prev='genesis';
  for(let i=0;i<log.length;i++){const e=log[i];
    if(e.prev!==prev||e.hash!==fingerprint(prev+'|'+canonical(e.event)))return{ok:false,reason:'chain-broken',at:i};
    prev=e.hash;}
  return{ok:true,count:log.length};
}
// 퍼저: 결정론 변이로 반례 탐색 (시드 고정, 재현 가능)
export function fuzzCases(seed,count){
  if(!Number.isSafeInteger(seed)||!Number.isSafeInteger(count)||count<0||count>1000)return{ok:false,reason:'shape'};
  let x=seed>>>0||1;const rnd=()=>{x^=x<<13;x^=x>>>17;x^=x<<5;x>>>=0;return x/4294967296;};
  const pool=[null,undefined,0,-1,1e250,Number.MAX_VALUE,NaN,Infinity,'','__proto__','constructor','../etc','<script>',[],{},[,,],{a:1}];
  const cases=[];for(let i=0;i<count;i++)cases.push(pool[Math.floor(rnd()*pool.length)]);
  return{ok:true,cases};
}
export function fuzzFunction(fn,seed,count){
  if(typeof fn!=='function')return{ok:false,reason:'shape'};
  const f=fuzzCases(seed,count);if(!f.ok)return f;
  let crashes=0;const crashCases=[];
  for(const c of f.cases){try{fn(c);}catch{crashes++;crashCases.push(String(c));}}
  return{ok:true,tested:f.cases.length,crashes,crashCases};
}
// 허니팟/카나리: 정상 UI에 없는 필드가 채워지면 봇 신호
export function checkHoneypot(form,decoyFields){
  const r=snap(form);if(!r.ok)return{ok:false,reason:r.reason};
  const hits=(decoyFields||[]).filter(f=>r.value[f]!==undefined&&r.value[f]!==''&&r.value[f]!==null);
  return{ok:true,bot:hits.length>0,hits};
}
// 이상 탐지: 이동평균 대비 급증 (계정 탈취/봇넷 패턴)
export function detectAnomaly(series,k){
  if(!Array.isArray(series)||series.length<4||series.some(v=>!Number.isFinite(v)||v<0))return{ok:false,reason:'shape'};
  const base=series.slice(0,-1),mean=base.reduce((a,b)=>a+b,0)/base.length;
  const sd=Math.sqrt(base.reduce((a,b)=>a+(b-mean)**2,0)/base.length)||1;
  const last=series[series.length-1],z=(last-mean)/sd;
  return{ok:true,anomaly:z>(k||3),z:Math.round(z*100)/100,mean:Math.round(mean*100)/100};
}
export const SECURITY_CONTRACT=Object.freeze({
  version:ENGINE_VERSION,defenseOnly:true,
  productionCrypto:'WebCrypto HMAC-SHA256/AES-GCM, secret은 서버/키체인 보관',
  rules:['입력은 descriptor 스냅샷 fail-closed','보상/저장 effect는 서명+nonce+만료','레이트리밋+지수백오프','감사 해시체인','최소권한 scope','퍼징 회귀 상시'],
});

// 상용 적용 계약 검사: 자체 지문은 인증·서명이 아니다. 검증된 MAC 어댑터,
// 서버 키 보관, 공유 저장소의 원자적 nonce 소비·레이트리밋 차감이 모두
// 갖춰지지 않으면 fail-closed로 상용 적용을 막는다(계획 반환, 실행 아님).
export function planProductionSecurity(input){
  const r=snap(input);if(!r.ok)return{ok:false,reason:r.reason};
  const c=r.value||{};const missing=[];
  if(c.macAdapter!=='webcrypto-hmac-sha256')missing.push('verified-mac-adapter');
  if(c.serverKeyCustody!==true)missing.push('server-key-custody');
  const n=c.nonceStore||{};
  if(n.shared!==true||n.atomicConsume!==true||!Number.isSafeInteger(n.capacity)||n.capacity<1||!Number.isSafeInteger(n.expiryMs)||n.expiryMs<1)missing.push('shared-atomic-nonce-store');
  const rl=c.rateLimitStore||{};
  if(rl.shared!==true||rl.atomicConsume!==true)missing.push('shared-atomic-rate-limit-store');
  if(c.auditSeparateFromUserInput!==true)missing.push('audit-input-separation');
  if(missing.length)return{ok:false,reason:'production-contract-incomplete',missing};
  return{ok:true,planOnly:true,productionReadyContract:true,missing:[]};
}
