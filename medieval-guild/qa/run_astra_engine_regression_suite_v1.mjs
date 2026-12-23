import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {runRegression} from './astra_engine_regression_suite_v1.mjs';
const report=await runRegression(p=>{
 const bytes=execFileSync('git',['show',p.head+':'+p.path],{maxBuffer:1048576});
 return {sha:createHash('sha1').update('blob '+bytes.length+'\0').update(bytes).digest('hex'),content:bytes.toString('utf8')};
});
console.log(JSON.stringify(report));
