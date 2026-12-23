import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {PINS,rehearse} from './astra_resource_gpu_worker_rehearsal_v1.mjs';
const apis=PINS.map(p=>{
 const bytes=execFileSync('git',['show',p.head+':'+p.path],{maxBuffer:1048576});
 if(createHash('sha1').update('blob '+bytes.length+'\0').update(bytes).digest('hex')!==p.blob)throw Error('blob mismatch');
 return new Function(bytes.toString('utf8').replace(/^export /gm,'')+'\nreturn '+p.name)();
});
console.log('ASTRA composite lifecycle QA '+await rehearse(...apis)+' PASS');
