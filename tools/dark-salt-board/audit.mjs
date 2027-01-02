import {isDeepStrictEqual as equal} from 'node:util';
import {mkdir,readFile,writeFile,rename,rmdir,open} from 'node:fs/promises';
import {constants} from 'node:fs';
import {createPublicKey,createPrivateKey} from 'node:crypto';
import {join} from 'node:path';
import {branch,file,checkBoard} from './board.mjs';
import {repo} from './github.mjs';

export const anchor='9200b5c5fcc48403c0d3465b6efde4c43ba7bff5';
function valid(sha){
  if(typeof sha!=='string'||!(/^[0-9a-f]{40}$/).test(sha))throw Error('목록 커밋 확인 실패');
  return sha;
}
export async function signingKey(path,trusted){
  if(!trusted)return null;
  const handle=await open(path,constants.O_RDONLY|constants.O_NOFOLLOW|constants.O_NONBLOCK).catch(e=>{
    if(e.code!=='ENOENT')throw e;
  });
  if(!handle)return null;
  try{
    const stat=await handle.stat();
    if(!stat.isFile()||stat.uid!==process.getuid?.()||(stat.mode&0o077)||stat.nlink!==1)
      throw Error('닷 전용 키 소유자 및 접근 권한을 확인하세요.');
    const key=createPrivateKey(await handle.readFile());
    if(key.asymmetricKeyType!=='ed25519'||!createPublicKey(key).equals(createPublicKey(trusted)))
      throw Error('닷 등록 키 불일치');
    return key;
  }finally{await handle.close();}
}

export function successor(before,after){
  if(after.revision<before.revision||after.tasks.length<before.tasks.length)throw Error('목록 삭제 또는 버전 역행');
  for(const task of before.tasks){
    const next=after.tasks[task.id-1];
    if(task.status==='done'&&!equal(task,next))throw Error('기존 닷 승인 변경 또는 삭제');
    if(next.version<task.version||(next.version===task.version&&!equal(next,task)))throw Error('항목 버전 충돌');
  }
}

// Reconstruct from immutable snapshots. The mutable board never supplies the trust root.
export function auditedReader(api,dir,trusted){
  const cursor=join(dir,'board-v1.cursor'),lock=cursor+'.lock';
  async function snapshot(commit){
    const r=await api(repo+'/contents/'+file+'?ref='+valid(commit));
    if(!r.content||r.encoding!=='base64')throw Error('공유 목록 조회 실패');
    const data=JSON.parse(Buffer.from(r.content,'base64').toString());
    if(data.dotPublicKey&&data.dotPublicKey!==trusted)throw Error('공개 키 불일치');
    return {sha:valid(r.sha),board:checkBoard({...data,dotPublicKey:trusted})};
  }
  async function read(expected){
    await mkdir(dir,{recursive:true,mode:0o700});
    await mkdir(lock,{mode:0o700}).catch(()=>{throw Error('이력 검사 잠금 확인 필요');});
    try{
      const last=valid(await readFile(cursor,'utf8').catch(e=>{
        if(e.code==='ENOENT')return anchor;
        throw e;
      }));
      const head=valid((await api(repo+'/branches/'+branch)).commit?.sha);
      if(expected&&head!==expected)throw Error('저장 직후 목록 변경. 다시 확인하세요.');
      const chain=[];
      for(let sha=head;sha!==last;){
        if(sha===anchor||chain.length>=1000)throw Error('이력 단절 또는 검사 범위 초과');
        const item=await api(repo+'/git/commits/'+sha);
        if(item.sha!==sha||item.parents?.length!==1)throw Error('목록 이력 단절 또는 병합');
        chain.push(sha);
        sha=valid(item.parents[0].sha);
      }
      let state=await snapshot(last);
      for(const sha of chain.reverse()){
        const next=await snapshot(sha);
        successor(state.board,next.board);
        state=next;
      }
      if(head!==last){
        const temp=join(lock,'next');
        await writeFile(temp,head,{flag:'wx',mode:0o600,flush:true});
        await rename(temp,cursor);
      }
      return state;
    }finally{await rmdir(lock);}
  }
  let queue=Promise.resolve();
  return expected=>{
    const result=queue.then(()=>read(expected));
    queue=result.catch(()=>{});
    return result;
  };
}
