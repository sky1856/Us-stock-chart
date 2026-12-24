// Actual loader source extracted; injected imports/timers, no browser/network.
import {readFileSync} from 'node:fs';
const source=readFileSync(new URL('../src/dungeon3d.js',import.meta.url),'utf8');
async function run(source,URLParser){
const grab=(s,re)=>{const m=s.match(re);if(!m)throw Error('missing '+re);return m[0]};
const mk=new Function('URLSearchParams',grab(source,/function optionalAstraEnabled\(search, key\) \{[\s\S]*?\n\}/)+'\n'+grab(source,/async function loadOptionalAstra\([^\n]+\) \{[\s\S]*?\n\}/)+'\nreturn {optionalAstraEnabled,loadOptionalAstra}');
const {optionalAstraEnabled:enabled,loadOptionalAstra:load}=mk(URLParser);
let n=0;const check=(name,v)=>{if(!v)throw Error(name);n++};
for(const [q,w] of [['',false],['?astra_gpu=0',false],['?astra_gpu=off',false],['?astra_gpu=false',false],['?astra_gpu=1',true],['?astra_gpu=on',true],['?astra_gpu=true',true],['?astra_opt=1',false],['?astra_gpu=YES',false]])check('flag '+q,enabled(q,'astra_gpu')===w);
let calls=0,timers=0,clears=0;const schedule=()=>++timers,unschedule=()=>clears++;
const factory=()=>42;const importer=()=>{calls++;return {factory}};
let r=await load(false,importer,'factory',schedule,unschedule);check('off no import/timer',r.reason==='off'&&r.factory===null&&calls===0&&timers===0);
r=await load(true,importer,'factory',schedule,unschedule);check('on valid',r.factory===factory&&r.reason===null&&calls===1&&clears===1);
r=await load(true,()=>Promise.reject(Error('404')),'factory',schedule,unschedule);check('async import rejects',r.reason==='load-failed'&&r.factory===null);
r=await load(true,()=>{throw SyntaxError('syntax')},'factory',schedule,unschedule);check('sync syntax failure',r.reason==='load-failed');
r=await load(true,()=>({factory:2}),'factory',schedule,unschedule);check('wrong export',r.reason==='missing-export');
r=await load(true,()=>({get factory(){throw Error('getter')}}),'factory',schedule,unschedule);check('export getter',r.reason==='load-failed');
let release;const pending=new Promise(resolve=>{release=resolve});
r=await load(true,()=>pending,'factory',fn=>{fn();return 99},unschedule);check('timeout',r.reason==='load-timeout'&&r.factory===null);release({factory});await Promise.resolve();check('late success cannot attach',r.factory===null);
const [a,b]=await Promise.all([load(true,()=>Promise.reject(Error('bad')),'factory',schedule,unschedule),load(true,importer,'factory',schedule,unschedule)]);check('independent failure',a.reason==='load-failed'&&b.factory===factory);
check('no static adapter import',!/^import\s+.*from\s+['"].*darkchoco_astra_(gpu_passes_v92|mobile_opt_v93)/m.test(source));
check('guarded factories',source.includes('if (createAstraGpuPasses) V92.passes')&&source.includes('if (createAstraMobileOptV93) V93.opt'));
return n;

}
console.log('ASTRA optional adapter loader: '+await run(source,URLSearchParams)+' PASS');
