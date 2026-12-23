// QA-only CLI: read exact historical Git blobs, never execute working-tree source.
import {spawnSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {PINS,runComparison} from './astra_sync_migration_rehearsal_v1.mjs';
const repo=process.argv[2]??'.';
const sources=Object.create(null);
for(const [key,head,file,blob] of PINS){
 const path='medieval-guild/src/dungeon/'+file;
 const r=spawnSync('git',['-C',repo,'show',head+':'+path],{timeout:15000,maxBuffer:2*1024*1024});
 if(r.error||r.signal||r.status!==0)throw Error('pinned source unavailable: '+key);
 const bytes=r.stdout;
 const actual=createHash('sha1').update('blob '+bytes.length+'\0').update(bytes).digest('hex');
 if(actual!==blob)throw Error('pinned source mismatch: '+key);
 sources[key]=bytes.toString('utf8');
}
const result=runComparison(sources);
if(result.checks!==76||result.scenarios!==4)throw Error('unexpected QA count');
console.log('ASTRA sync migration rehearsal: '+result.checks+'/76 PASS; '+result.scenarios+' scenarios; pinned blobs verified');
