// Run from repository root: node medieval-guild/qa/run_dark_salt_source_catalog_v1.mjs <40hex commit>
import {execFileSync} from 'node:child_process';
import {auditSourceCatalog} from '../src/dungeon/dark_salt_engine_source_catalog_v1.mjs';
const build=process.argv[2];
if(!/^[0-9a-f]{40}$/.test(build??''))throw Error('exact commit SHA required');
const git=(args,maxBuffer=16*1024*1024)=>execFileSync('git',args,{encoding:'utf8',maxBuffer});
if(git(['rev-parse','--verify',build+'^{commit}']).trim()!==build)throw Error('commit mismatch');
const lines=git(['ls-tree','-r','-z',build,'--','medieval-guild/src']).split('\0').filter(Boolean);
const records=[];let size=0;
for(const line of lines){
 const m=/^100(?:644|755) blob ([0-9a-f]{40})\t(medieval-guild\/src\/[a-zA-Z0-9_./-]+\.(?:m?js))$/.exec(line);
 if(!m){if(/\.(?:m?js)$/.test(line))throw Error('unsupported source tree entry');continue;}
 if(records.length>=10000)throw Error('file limit');
 const source=git(['cat-file','blob',m[1]],4*1024*1024);size+=source.length;if(size>64*1024*1024)throw Error('source size');
 records.push({path:m[2],blob:m[1],source});
}
console.log(JSON.stringify(auditSourceCatalog({build,records,coverage:'git-src-tree'}),null,2));
