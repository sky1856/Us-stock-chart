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
export function checkBoard(board){
  requireValue(board.schema===1 && Array.isArray(board.tasks),'목록 형식을 확인하세요.');
  for(const task of board.tasks){
    requireValue(['open','locked','review','done'].includes(task.status),'알 수 없는 상태입니다.');
    if(task.status==='done'){
      requireValue(board.dotPublicKey && task.review?.actor?.endsWith('/DOT') &&
        task.review.decision==='approve' && task.signature &&
        verify(null,evidence(task),createPublicKey(board.dotPublicKey),Buffer.from(task.signature,'base64')),
        '닷 승인 서명 검증 실패');
    }
  }
  return board;
}
export function change(current,actor,command,at=new Date().toISOString(),privateKey){
  checkBoard(current);
  requireValue(current.schema===1 && Array.isArray(current.tasks) && Number.isSafeInteger(current.revision),'목록 형식을 확인하세요.');
  const board=structuredClone(current);
  const {action,id,version}=command;
  let task;
  if(action==='add'){
    const title=clean(command.title,100);
    requireValue(!board.tasks.some(t=>key(t.title)===key(title)&&t.status!=='done'),'같은 제목의 작업이 이미 있습니다.');
    task={id:board.tasks.length+1,title,paths:scope(command.paths),author:actor,created:at,
          status:'open',owner:null,version:0,result:null};
    board.tasks.push(task);
  }else{
    task=board.tasks.find(t=>t.id===id);
    requireValue(task && task.version===version,'작업 상태가 변경됐습니다. 새로고침해 주세요.');
    if(action==='claim'){
      requireValue(task.status==='open','이미 선점했거나 완료된 작업입니다.');
      const other=board.tasks.find(t=>['locked','review'].includes(t.status)&&t.paths.some(x=>task.paths.some(y=>overlap(x,y))));
      requireValue(!other,other&&('#'+other.id+' '+other.owner+' 작업과 수정 범위가 겹칩니다.'));
      task.status='locked';
      task.owner=actor;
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
        task.owner=null;
        task.review=null;task.result=null;task.pr=null;task.head=null;
      }else if(action==='submit'){
        task.result=clean(command.result,240);
        requireValue(Number.isSafeInteger(command.pr)&&command.pr>0&&/^[a-f0-9]{40}$/.test(command.head),'PR과 커밋을 확인하세요.');
        task.pr=command.pr;
        task.head=command.head;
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
export async function submit(store,actor,command,privateKey){
  const {board,sha}=await store.read();
  if(command.action==='submit'){
    requireValue(Number.isSafeInteger(command.pr)&&command.pr>0,'PR 번호를 입력하세요.');
    command={...command,head:await store.head(command.pr)};
  }
  if(command.action==='approve'){
    const t=board.tasks.find(t=>t.id===command.id);
    requireValue(t?.status==='review'&&await store.head(t.pr)===t.head,'PR이 변경됐습니다. 수정 요청 후 다시 제출하세요.');
  }
  const next=change(board,actor,command,undefined,privateKey);
  const content=JSON.stringify(next,null,2)+'\n';
  requireValue(Buffer.byteLength(content)<900000,'목록이 가득 찼습니다. 완료 이력을 보관해 주세요.');
  await store.write(sha,content,actor+' '+command.action+' #'+(command.action==='add'?next.tasks.length:command.id));
  return next;
}
