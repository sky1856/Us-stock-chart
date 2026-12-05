import {createHash} from 'node:crypto';
import {readFile,mkdir,link,unlink,writeFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import {resolve,join} from 'node:path';

import {collect,parseMarket} from '../../supabase/functions/_shared/ckq_strategy_research_engine.mjs';
export {collect,parseMarket};
const hash=x=>createHash('sha256').update(x).digest('hex');
const fail=msg=>{throw new Error(msg)};
async function immutable(path,data){
  const tmp=path+'.'+process.pid+'.tmp';
  await writeFile(tmp,data,{flag:'wx',mode:0o600});
  try{await link(tmp,path);}
  catch(e){if(e.code!=='EEXIST'||!(await readFile(path)).equals(Buffer.from(data))) throw e;}
  finally{await unlink(tmp);}
}
async function main(){
  const [snapshot,configFile,archive,commit,datasetSha]=process.argv.slice(2);
  if(!snapshot||!configFile||!archive||!/^[0-9a-f]{40}$/.test(commit??'')||
      !/^[0-9a-f]{64}$/.test(datasetSha??'')) fail('usage: node collect.mjs SCANNER_DATA_JS RUN_CONFIG PRIVATE_ARCHIVE GIT_COMMIT EXPECTED_SHA256');
  const raw=await readFile(snapshot);
  if(raw.length>18000000||hash(raw)!==datasetSha) fail('scanner_digest_mismatch');
  const code=await readFile(new URL('../../supabase/functions/_shared/ckq_strategy_research_engine.mjs',import.meta.url));
  const result=collect(parseMarket(raw),JSON.parse(await readFile(configFile,'utf8')),
    {repository:'sky1856/Us-stock-chart',path:'scripts/data.js',commit,sha256:datasetSha,collectorSha256:hash(code)});
  const base=resolve(archive), sourceDir=join(base,'snapshots'), runsDir=join(base,'runs');
  for(const dir of [base,sourceDir,runsDir]) await mkdir(dir,{recursive:true,mode:0o700});
  await immutable(join(sourceDir,datasetSha+'.js'),raw);
  await immutable(join(runsDir,result.manifest.runId+'.json'),JSON.stringify(result)+'\n');
  console.log(JSON.stringify(result.manifest));
}
if(process.argv[1]&&pathToFileURL(resolve(process.argv[1])).href===import.meta.url) await main();

