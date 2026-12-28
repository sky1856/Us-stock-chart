import {createHash} from 'node:crypto';
import {execFile} from 'node:child_process';
export const repo='repos/sky1856/Us-stock-chart';
export async function gh(path,payload){
  const args=['api','--hostname','github.com',path];
  if(payload)args.push('--method','PUT','--input','-');
  const raw=await new Promise((resolve,reject)=>{
    const child=execFile('gh',args,{timeout:45000,maxBuffer:48*1024*1024},(err,out)=>{
      if(err)reject(Error('GitHub 요청 실패. 목록을 다시 읽고 권한과 저장 상태를 확인하세요.'));
      else resolve(out);
    });
    child.stdin.on('error',()=>{});
    child.stdin.end(payload?JSON.stringify(payload):undefined);
  });
  return JSON.parse(raw);
}

// GitHub file listing is paginated. Never accept a truncated or mixed diff.
export async function inspectPR(number,api=gh,merged=false){
  if(!Number.isSafeInteger(number)||number<1)throw Error('PR 번호 오류');
  const route=repo+'/pulls/'+number;
  const before=await api(route);
  const total=before.changed_files;
  if(before.number!==number||before.base?.repo?.full_name!=='sky1856/Us-stock-chart'||
    (merged?!before.merged_at:before.state!=='open')||
    !Number.isSafeInteger(total)||total<1||total>3000)throw Error('PR 상태 또는 변경 파일 수를 확인하세요.');
  const names=new Set(),paths=new Set(),changes=[];
  for(let page=1;names.size<total;page++){
    const rows=await api(route+'/files?per_page=100&page='+page);
    if(rows.length!==Math.min(100,total-names.size))throw Error('변경 목록 누락');
    for(const f of rows){
      if(!f.filename||names.has(f.filename)||(f.status==='renamed'&&!f.previous_filename))throw Error('변경 파일 정보 오류');
      changes.push([f.filename,f.previous_filename??null,f.status,f.sha,f.additions,f.deletions,f.patch??null]);
      names.add(f.filename);paths.add(f.filename);
      if(f.previous_filename)paths.add(f.previous_filename);
    }
  }
  const after=await api(route);
  if(after.head.sha!==before.head.sha||after.base.sha!==before.base.sha||
     after.state!==before.state||after.changed_files!==total)throw Error('PR이 변경됐습니다. 다시 확인하세요.');
  changes.sort((a,b)=>a[0]<b[0]?-1:1);
  const digest=createHash('sha256').update(JSON.stringify([before.base.sha,before.head.sha,changes])).digest('hex');
  return {digest,head:before.head.sha,paths:[...paths].sort(),base:before.base.sha};
}
