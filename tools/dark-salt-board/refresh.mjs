// Refresh the local read-only index. Publish via a reviewed code change.
import {readFile,writeFile,rename} from 'node:fs/promises';
import {gh,inspectPR,repo} from './github.mjs';
const path=new URL('history.json',import.meta.url);
const records=JSON.parse(await readFile(path,'utf8'));
const byPR=new Map(records.map(t=>[t.pr,t]));
const args=process.argv.slice(2);
const selected=new Set();
if(args.length){
  for(const input of args){
    if(!/^[1-9]\d*$/.test(input))throw Error('PR 번호 오류');
    selected.add(Number(input));
  }
}else{
  for(let page=1;;page++){
    const list=await gh(repo+'/pulls?state=all&per_page=50&page='+page);
    for(const pr of list){
      if(pr.number<=1||pr.number===896)continue;
      if(pr.state!=='open'&&!pr.merged_at&&!byPR.has(pr.number))continue;
      const old=byPR.get(pr.number);
      if(old?.head===pr.head.sha&&((old.status==='merged'&&pr.merged_at)||
        (old.status!=='merged'&&pr.state==='open')))continue;
      selected.add(pr.number);
    }
    if(list.length<50)break;
  }
}
for(const n of selected){
  const pr=await gh(repo+'/pulls/'+n);
  if(!pr.merged_at&&pr.state!=='open'){byPR.delete(n);continue}
  if(pr.merged_at&&pr.base.ref!=='main')continue;
  const info=await inspectPR(n,gh,!!pr.merged_at);
  if(info.head!==pr.head.sha)throw Error('PR 변경 감지 #'+n);
  if(!info.paths.some(p=>p.startsWith('medieval-guild/'))){byPR.delete(n);continue}
  const old=byPR.get(n);
  const same=old?.head===info.head;
  byPR.set(n,{pr:n,title:pr.title,owner:pr.head.ref.split('/')[0].toUpperCase(),
    date:pr.merged_at||pr.updated_at,head:info.head,
    status:pr.merged_at?'merged':same?old.status:'pending',paths:info.paths,
    ...(same&&old.url?{url:old.url,result:old.result}:{})});
}
const rows=[...byPR.values()].sort((a,b)=>b.date.localeCompare(a.date));
const temp=new URL('history.tmp',import.meta.url);
await writeFile(temp,'[\n'+rows.map(x=>JSON.stringify(x)).join(',\n')+'\n]\n');
await rename(temp,path);
if(!args.length){
  const main=(await gh(repo+'/branches/main')).commit.sha;
  await writeFile(new URL('snapshot.json',import.meta.url),JSON.stringify({main,at:new Date().toISOString()})+'\n');
}
console.log('이력 갱신',rows.length);
