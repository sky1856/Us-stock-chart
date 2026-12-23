import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {PINS,rehearse} from './astra_bottleneck_integration_qa_v1.mjs';
const exports=PINS.map(p=>{
 const bytes=execFileSync('git',['show',p.head+':'+p.path],{maxBuffer:1048576});
 const hash=createHash('sha1').update('blob '+bytes.length+'\0').update(bytes).digest('hex');
 if(hash!==p.blob)throw Error('blob mismatch '+p.path);
 return new Function(bytes.toString('utf8').replace(/^export /gm,'')+'\nreturn '+p.name)();
});
console.log('ASTRA bottleneck integration QA '+rehearse(...exports)+' PASS');
