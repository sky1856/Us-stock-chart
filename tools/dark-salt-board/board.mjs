import {engines,classify} from './engines.mjs';
import {sign,verify,createPublicKey} from 'node:crypto';
export const file = 'dev-board.json';
export const branch = 'astra/dark-salt-board-data-v1';
export const empty = () => ({schema:1,revision:0,tasks:[]});
function requireValue(ok,message) { if(!ok) throw new Error(message); }
function clean(s,max) {
  requireValue(typeof s==='string' && s.trim() && s.length<=max && !/[\x00-\x1f]/.test(s),'입력값과 길이를 확인하세요.');
  return s.trim().normalize('NFC');
}
export function identity(login,name){
  const label=clean(name,32).toUpperCase();
  requireValue(/^[A-Z0-9가-힣_-]+$/.test(label),'작업자 이름을 확인하세요.');
  return clean(login,80).toLowerCase()+'/'+label;
}
function scope(input){
  const items=clean(input,1500).split(',').map(raw=>{
    const path=clean(raw,240).replaceAll('\\','/').replace(/\/+$/,'');
    requireValue(!/[:*?"<>|]/.test(path)&&path.split('/').every(p=>p&&p!=='.'&&p!=='..'&&p===p.trim()),'저장소 기준 파일 또는 폴더 경로를 입력하세요.');
    return path;
  });
  return [...new Set(items)].sort();
}
function overlap(x,y){
  const a=x.toLowerCase()+'/',b=y.toLowerCase()+'/';
  return a.startsWith(b)||b.startsWith(a);
}
const key=s=>s.normalize('NFKC').replace(/\s+/g,'').toLowerCase();
function evidence(task){
  const {signature,...record}=task;
  return Buffer.from(JSON.stringify(['sky1856/Us-stock-chart',branch,record]));
}
const positive=n=>Number.isSafeInteger(n)&&n>0;
const validActor=a=>typeof a==='string'&&/^[a-z0-9_-]+\/[A-Z0-9가-힣_-]{1,32}$/.test(a);
const commit=x=>typeof x==='string'&&/^[a-f0-9]{40}$/.test(x);
const active=t=>['locked','review'].includes(t.status);
function inScope(paths,actual){
  return paths.some(p=>actual===p||actual.startsWith(p+'/'));
}
function checkDiff(task,info){
  requireValue(commit(info?.head)&&Array.isArray(info.paths)&&info.paths.length>0,'변경 파일 확인 실패');
  const outside=info.paths.find(x=>!inScope(task.paths,x));
  requireValue(outside===undefined,'잠금 범위 밖의 파일이 있습니다. '+outside);
}
export function checkBoard(board){
  requireValue(board.schema===1 && Array.isArray(board.tasks)&&Number.isSafeInteger(board.revision),'목록 형식을 확인하세요.');
  const reserved=[],prs=new Set(),heads=new Set();
  let revision=0;
  for(const [index,task] of board.tasks.entries()){
    requireValue(task.id===index+1&&positive(task.version)&&validActor(task.author),'항목 번호·버전·작성자 오류');
    revision+=task.version;
    requireValue(task.engine===undefined||(typeof task.engine==='string'&&Object.hasOwn(engines,task.engine)),'엔진 분류 오류');
    requireValue(['open','locked','review','done'].includes(task.status),'알 수 없는 상태입니다.');
    requireValue(clean(task.title,100)===task.title&&Array.isArray(task.paths)&&
      JSON.stringify(task.paths)===JSON.stringify(scope(task.paths.join(','))),'제목 또는 경로 오류');
    requireValue(task.status==='open'?task.owner===null:validActor(task.owner),'담당자 오류');
    if(active(task)){
      requireValue(!reserved.some(x=>task.paths.some(y=>overlap(x,y))),'활성 경로 중복');
      reserved.push(...task.paths);
    }
    const returned=task.status==='locked'&&task.review?.decision==='return';
    if(returned||task.status==='review'||task.status==='done'){
      requireValue(positive(task.pr)&&commit(task.head)&&clean(task.result,240)===task.result,'PR 정보 오류');
      requireValue(!prs.has(task.pr)&&!heads.has(task.head),'이미 사용한 PR 또는 커밋입니다.');
      prs.add(task.pr);heads.add(task.head);
      if(task.base!=null||task.digest!=null)requireValue(commit(task.base)&&/^[a-f0-9]{64}$/.test(task.digest),'검수 기준 정보 오류');
      if(task.files!=null)checkDiff(task,{paths:task.files,head:task.head});
    }else requireValue(task.pr==null&&task.head==null&&task.result==null&&task.files==null,'미제출 상태 오류');
    if(returned||task.status==='done'){
      requireValue(task.review?.head===task.head&&validActor(task.review.actor)&&task.review.actor.endsWith('/DOT')&&
        clean(task.review.note,500)===task.review.note,'검수 기록 오류');
    }else requireValue(task.review==null,'검수 상태 오류');
    if(task.status==='done'){
      requireValue(board.dotPublicKey && task.review.decision==='approve' && task.signature &&
        createPublicKey(board.dotPublicKey).asymmetricKeyType==='ed25519'&&
        verify(null,evidence(task),createPublicKey(board.dotPublicKey),Buffer.from(task.signature,'base64')),
        '닷 승인 서명 검증 실패');
    }else requireValue(!Object.hasOwn(task,'signature'),'승인 서명과 상태가 다릅니다.');
  }
  requireValue(board.revision===revision,'목록 버전 오류');
  return board;
}

const feature=s=>key(s).replace(/[\p{P}\p{S}]/gu,'');
export function matches(board,history,title,paths){
  const target=feature(title);
  const rows=[...board.tasks.filter(t=>t.status==='done'),...history];
  return rows.flatMap(t=>{
    const same=(target&&feature(t.title)===target)||key(t.title)===key(title);
    const other=feature(t.title);
    const related=Math.min(other.length,target.length)>=4&&(other.includes(target)||target.includes(other));
    const shared=t.paths.some(x=>paths.some(y=>overlap(x,y)));
    if(!same&&!related&&!shared)return [];
    return [{pr:t.pr,title:t.title,reason:same?'동일 제목':shared?'경로 겹침':'유사 제목',exact:!!same}];
  }).sort((a,b)=>Number(b.exact)-Number(a.exact));
}
function checkHistory(board,history,title,paths,reason){
  const found=matches(board,history,title,paths);
  const duplicate=found.find(x=>x.exact);
  requireValue(!duplicate,'이미 이력에 있는 작업입니다. PR #'+duplicate?.pr+' 후속 변경은 구체적인 새 제목으로 등록하세요.');
  if(found.length){
    requireValue(typeof reason==='string'&&reason.trim().length>=4,'기존 작업과 겹칩니다. PR #'+found.slice(0,4).map(x=>x.pr).join(', #')+' 확인 후 변경 사유를 입력하세요.');
    return clean(reason,240);
  }
  return null;
}
export function preview(board,history,command){
  return matches(board,history,clean(command.title,100),scope(command.paths));
}
export function change(current,actor,command,at=new Date().toISOString(),privateKey,history=[]){
  checkBoard(current);
  requireValue(current.schema===1 && Array.isArray(current.tasks) && Number.isSafeInteger(current.revision),'목록 형식을 확인하세요.');
  const board=structuredClone(current);
  const {action,id,version}=command;
  let task;
  if(action==='add'){
    const title=clean(command.title,100);
    requireValue(!board.tasks.some(t=>key(t.title)===key(title)&&t.status!=='done'),'같은 제목의 작업이 이미 있습니다.');
    const paths=scope(command.paths);
    const reason=checkHistory(board,history,title,paths,command.reason);
    const engine=command.engine||classify({title,paths});
    task={id:board.tasks.length+1,title,paths,engine,reason,author:actor,created:at,
          status:'open',owner:null,version:0,result:null};
    board.tasks.push(task);
  }else{
    task=board.tasks.find(t=>t.id===id);
    requireValue(task && task.version===version,'작업 상태가 변경됐습니다. 새로고침해 주세요.');
    if(action==='claim'){
      requireValue(task.status==='open','이미 선점했거나 완료된 작업입니다.');
      task.reason=checkHistory(board,history,task.title,task.paths,command.reason||task.reason);
      const other=board.tasks.find(t=>['locked','review'].includes(t.status)&&t.paths.some(x=>task.paths.some(y=>overlap(x,y))));
      requireValue(!other,other&&('#'+other.id+' '+other.owner+' 작업과 수정 범위가 겹칩니다.'));
      task.status='locked';
      task.owner=actor;
    }else if(action==='withdraw'){
      requireValue(task.owner===actor&&task.status==='review','검수 요청자만 제출을 취소할 수 있습니다.');
      task.status='locked';
      task.pr=null;task.head=null;task.result=null;task.files=null;task.base=null;task.digest=null;
    }else if(action==='approve'||action==='return'){
      requireValue(task.status==='review','검수 대기 상태가 아닙니다.');
      requireValue(actor.endsWith('/DOT') && privateKey && board.dotPublicKey,'등록된 닷만 검수할 수 있습니다.');
      requireValue(createPublicKey(board.dotPublicKey).asymmetricKeyType==='ed25519' &&
        createPublicKey(privateKey).export({type:'spki',format:'pem'})===board.dotPublicKey,'닷 전용 키가 일치하지 않습니다.');
      requireValue(command.head===task.head,'제출 커밋이 다릅니다.');
      task.review={actor,decision:action,note:clean(command.note,500),at,head:task.head};
      task.status=action==='approve'?'done':'locked';
    }else{
      requireValue(task.status==='locked'&&task.owner===actor,'현재 선점자만 처리할 수 있습니다.');
      if(action==='release'){
        task.status='open';
        task.owner=null;task.files=null;task.base=null;task.digest=null;
        task.review=null;task.result=null;task.pr=null;task.head=null;
      }else if(action==='submit'){
        task.result=clean(command.result,240);
        requireValue(Number.isSafeInteger(command.pr)&&command.pr>0&&/^[a-f0-9]{40}$/.test(command.head),'PR과 커밋을 확인하세요.');
        task.pr=command.pr;
        task.head=command.head;
        task.files=command.files??null;
        task.base=command.base??null;task.digest=command.digest??null;
        task.review=null;
        task.status='review';
      }else throw new Error('지원하지 않는 작업입니다.');
    }
  }
  task.updated=at;
  task.version++;
  board.revision++;
  if(action==='approve')task.signature=sign(null,evidence(task),privateKey).toString('base64');
  return checkBoard(board);
}

// One blob for the entire board, including path conflicts across different rows.
// Never retry a stale write as a fresh command or report success on network failure.
export async function submit(store,actor,command,privateKey,history=[]){
  const {board,sha}=await store.read();
  checkBoard(board);
  if(command.action==='submit'){
    requireValue(Number.isSafeInteger(command.pr)&&command.pr>0,'PR 번호를 입력하세요.');
    const t=board.tasks.find(t=>t.id===command.id);
    requireValue(t?.status==='locked'&&t.owner===actor,'선점자만 제출할 수 있습니다.');
    const info=await store.inspect(command.pr,t);
    checkDiff(t,info);
    requireValue(!history.some(x=>x.status!=='pending'&&(x.pr===command.pr||x.head===info.head)),'이미 이력에 등록된 PR 또는 커밋입니다.');
    requireValue(commit(info.base)&&/^[a-f0-9]{64}$/.test(info.digest),'기준 커밋과 변경 내역을 확인하세요.');
    command={...command,head:info.head,files:info.paths,base:info.base,digest:info.digest};
  }
  if(command.action==='approve'){
    const t=board.tasks.find(t=>t.id===command.id);
    requireValue(t?.status==='review','검수 대기 상태가 아닙니다.');
    const info=await store.inspect(t.pr,t);
    requireValue(info.head===t.head,'PR이 변경됐습니다. 수정 요청 후 다시 제출하세요.');
    checkDiff(t,info);
    requireValue(commit(t.base)&&t.base===info.base&&t.digest&&t.digest===info.digest,'기준 커밋 또는 변경 내역이 달라졌습니다. 재제출하세요.');
    requireValue(t.files&&JSON.stringify(t.files)===JSON.stringify(info.paths),'변경 목록이 다릅니다. 재제출하세요.');
  }
  const next=change(board,actor,command,undefined,privateKey,history);
  const content=JSON.stringify(next,null,2)+'\n';
  requireValue(Buffer.byteLength(content)<900000,'목록이 가득 찼습니다. 완료 이력을 보관해 주세요.');
  await store.write(sha,content,actor+' '+command.action+' #'+(command.action==='add'?next.tasks.length:command.id));
  return next;
}
