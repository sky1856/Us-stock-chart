import assert from 'node:assert';
import * as S from '../src/rpg/dark_muse_security_v53.js';
let n=0;const t=(name,fn)=>{fn();n++;console.log('ok',name);};
t('version',()=>assert.equal(S.ENGINE_VERSION,'0.8.0'));
t('prototype pollution blocked',()=>{assert.equal(S.safeSnapshot(JSON.parse('{"__proto__":{"x":1}}')).ok,false);assert.equal({}.x,undefined);});
t('getter not executed',()=>{let c=0;const o={};Object.defineProperty(o,'a',{enumerable:true,get(){c++;throw 1;}});assert.equal(S.safeSnapshot(o).ok,false);assert.equal(c,0);});
t('sparse/cycle',()=>{assert.equal(S.safeSnapshot([,,]).ok,false);const a={};a.self=a;assert.equal(S.safeSnapshot(a).ok,false);});
t('timing equal',()=>{assert.ok(S.timingSafeEqual('abc','abc'));assert.ok(!S.timingSafeEqual('abc','abd'));assert.ok(!S.timingSafeEqual('abc','abcd'));});
t('seal/open',()=>{const s=S.sealEnvelope({gold:10},'0123456789abcdef','nonce_1234',2000);assert.ok(s.ok);assert.ok(S.openEnvelope(s.envelope,'0123456789abcdef',1000,[]).ok);});
t('tamper blocked',()=>{const s=S.sealEnvelope({gold:10},'0123456789abcdef','nonce_1234',2000);const e={...s.envelope,payload:{gold:9999}};assert.equal(S.openEnvelope(e,'0123456789abcdef',1000,[]).reason,'tampered');});
t('replay blocked',()=>{const s=S.sealEnvelope({gold:10},'0123456789abcdef','nonce_1234',2000);assert.equal(S.openEnvelope(s.envelope,'0123456789abcdef',1000,['nonce_1234']).reason,'replay');});
t('expired/weak',()=>{const s=S.sealEnvelope({gold:10},'0123456789abcdef','nonce_1234',2000);assert.equal(S.openEnvelope(s.envelope,'0123456789abcdef',3000,[]).reason,'expired');assert.equal(S.sealEnvelope({},'short','nonce_1234',1).ok,false);});
t('rate limit backoff',()=>{let st=null,now=0,allowed=0;for(let i=0;i<15;i++){const r=S.planRateLimit(st,now,{capacity:10,refillPerSec:0});st=r.state;if(r.allowed)allowed++;}assert.equal(allowed,10);assert.ok(st.blockedUntil>0);});
t('path traversal',()=>{assert.equal(S.safePath('../secret','medieval-guild').ok,false);assert.equal(S.safePath('a/b.js','medieval-guild').path,'medieval-guild/a/b.js');assert.equal(S.safePath('https://x','r').ok,false);});
t('escape html',()=>assert.equal(S.escapeHtml('<script>"x"</script>'),'&lt;script&gt;&quot;x&quot;&lt;/script&gt;'));
t('capability',()=>{assert.ok(S.checkCapability({scopes:['read','reward'],expiresAt:2000},['reward'],1000).ok);assert.equal(S.checkCapability({scopes:['read'],expiresAt:2000},['reward'],1000).ok,false);assert.equal(S.checkCapability({scopes:['reward'],expiresAt:500},['reward'],1000).reason,'expired');});
t('audit chain',()=>{let log=[];log=S.appendAudit(log,{a:1}).log;log=S.appendAudit(log,{b:2}).log;assert.ok(S.verifyAudit(log).ok);log[0]={...log[0],event:{a:999}};assert.equal(S.verifyAudit(log).ok,false);});
t('fuzz deterministic',()=>{assert.deepEqual(S.fuzzCases(42,20).cases,S.fuzzCases(42,20).cases);});
t('fuzz function',()=>{const r=S.fuzzFunction(v=>{if(v===null)throw 1;},7,100);assert.ok(r.tested===100&&r.crashes>0);});
t('honeypot',()=>{assert.ok(S.checkHoneypot({name:'a',website:'spam'},['website']).bot);assert.ok(!S.checkHoneypot({name:'a',website:''},['website']).bot);});
t('anomaly',()=>{assert.ok(S.detectAnomaly([10,11,9,10,11,500]).anomaly);assert.ok(!S.detectAnomaly([10,11,9,10,11,12]).anomaly);});
t('contract defense only',()=>assert.ok(S.SECURITY_CONTRACT.defenseOnly));

t('nonce store required',()=>{const s=S.sealEnvelope({gold:10},'0123456789abcdef','nonce_1234',2000);assert.equal(S.openEnvelope(s.envelope,'0123456789abcdef',1000).reason,'nonce-store-required');});
t('production contract fail-closed',()=>{assert.equal(S.planProductionSecurity({}).ok,false);
  assert.ok(S.planProductionSecurity({macAdapter:'webcrypto-hmac-sha256',serverKeyCustody:true,nonceStore:{shared:true,atomicConsume:true,capacity:1000,expiryMs:60000},rateLimitStore:{shared:true,atomicConsume:true},auditSeparateFromUserInput:true}).ok);});

console.log(`PASS ${n}/${n}`);
