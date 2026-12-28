import test from 'node:test';
import assert from 'node:assert/strict';
import {generateKeyPairSync} from 'node:crypto';
import {empty,change,checkBoard,submit} from './board.mjs';
const A='shared/ASTRA',B='shared/CHOCO',D='shared/DOT';
const keys=generateKeyPairSync('ed25519'),key=keys.privateKey;
const start=empty();
start.dotPublicKey=keys.publicKey.export({format:'pem',type:'spki'});
const add={action:'add',title:'엔진 작업',paths:'src/game'};
const b=change(start,A,add);
const claim={action:'claim',version:1,id:1};
const locked=change(b,B,claim);
const head='a'.repeat(40);
const send={action:'submit',id:1,version:2,result:'테스트 통과',pr:895,head};
const review=change(locked,B,send);
const approve={action:'approve',id:1,version:3,head,note:'코드와 테스트 확인'};
test('등록자와 선점자 분리 및 중복 방지',()=>{
 assert.equal(locked.tasks[0].owner,B);
 assert.throws(()=>change(b,B,{...add,title:'엔진작업'}));
 assert.throws(()=>change(b,B,{...add,title:'경로',paths:'src/../game'}));
 assert.throws(()=>change(locked,A,claim));
 assert.throws(()=>change(locked,A,send));
 assert.throws(()=>change(locked,B,{...send,action:'done'}));
});
test('선점 경쟁 50건 중 한 건만 저장',async()=>{
 let state=b;
 const store={async read(){return {board:state,sha:state.revision}},async write(sha,s){
   if(sha!==state.revision)throw Error('conflict');state=JSON.parse(s);
 }};
 const r=await Promise.allSettled(Array.from({length:50},(_,i)=>submit(store,'actor/'+i,claim)));
 assert.equal(r.filter(x=>x.status==='fulfilled').length,1);
 assert.equal(state.revision,2);
});
test('개발·검수 중 경로 잠금 및 승인 시 해제',()=>{
 for(const state of [locked,review,change(review,D,approve,undefined,key)]){
  const next=change(state,A,{...add,title:'관련 작업',reason:'다음 버전 수정',paths:'SRC\\game/engine.js'});
  const act=()=>change(next,A,{...claim,id:2});
  if(state.tasks[0].status==='done')assert.equal(act().tasks[1].owner,A);
  else assert.throws(act);
 }
});
test('다른 작업자 반납 불가, 재선점 뒤 과거 요청 거절',()=>{
 const release={action:'release',id:1,version:2};
 assert.throws(()=>change(locked,A,release));
 const reset=change(locked,B,release);
 const again=change(reset,B,{...claim,version:3});
 assert.throws(()=>change(again,B,send));
 assert.throws(()=>change(review,B,{...release,version:3}));
});
test('닷 이름만으로 승인 불가, 다른 키 및 커밋 거절',()=>{
 for(const [actor,k] of [[A,key],[D,null],[D,generateKeyPairSync('ed25519').privateKey]])
  assert.throws(()=>change(review,actor,approve,undefined,k));
 assert.throws(()=>change(review,D,{...approve,head:'b'.repeat(40)},undefined,key));
 assert.throws(()=>change(review,D,{...approve,note:' '},undefined,key));
});
test('수정 요청 뒤 담당자 유지 및 재검수',()=>{
 const back=change(review,D,{...approve,action:'return'},undefined,key);
 assert.equal(back.tasks[0].owner,B);
 assert.equal(back.tasks[0].status,'locked');
 const next=change(back,B,{...send,version:4});
 assert.throws(()=>change(next,D,approve,undefined,key));
 const done=change(next,D,{...approve,version:5},undefined,key);
 assert.equal(done.tasks[0].status,'done');
 checkBoard(JSON.parse(JSON.stringify(done)));
 done.tasks[0].result='edited';
 assert.throws(()=>checkBoard(done));
});
test('PR 변경 시 승인 중단',async()=>{
 const store={read:async()=>({board:review}),inspect:async()=>({head:'b'.repeat(40)})};
 await assert.rejects(submit(store,D,approve,key),/PR이 변경/);
});
test('저장 실패를 성공으로 보고하지 않음',async()=>{
 await assert.rejects(submit({read:async()=>({board:b}),write:async()=>{throw Error('offline')}},B,claim),/offline/);
});

import {readFileSync} from 'node:fs';
import {inspectPR} from './github.mjs';
import {preview} from './board.mjs';
const history=JSON.parse(readFileSync(new URL('history.json',import.meta.url)));
test('과거 PR 이력은 중복 없이 검색하고 최종 승인과 구분',()=>{
 assert.equal(new Set(history.map(t=>t.pr)).size,history.length);
 for(const t of history){
  assert.ok(['merged','module','pending'].includes(t.status));
  assert.ok(t.paths.some(x=>x.startsWith('medieval-guild/')));
  assert.match(t.head,/^[0-9a-f]{40}$/);
  assert.ok(Number.isFinite(Date.parse(t.date)));
 }
 assert.equal(history.find(t=>t.pr===895).status,'module');
 assert.equal(history.find(t=>t.pr===893).status,'merged');
 assert.equal(history.find(t=>t.pr===894).status,'pending');
});
test('기존 제목 차단 및 경로 중복 사유 확인',()=>{
 const x=history.find(t=>t.pr===509);
 assert.throws(()=>change(start,A,{...add,title:x.title},undefined,null,history),/이력/);
 const follow={...add,paths:x.paths[0]};
 assert.ok(preview(start,history,follow).some(t=>t.pr===509));
 assert.throws(()=>change(start,A,follow,undefined,null,history),/사유/);
 const ok=change(start,A,{...follow,reason:'누락된 회귀 검사 추가'},undefined,null,history);
 assert.equal(ok.tasks[0].status,'open');
 assert.throws(()=>change(change(start,A,follow),B,claim,undefined,null,history),/사유/);
});
test('승인 작업 재등록과 상태 변조 거절',()=>{
 const done=change(review,D,approve,undefined,key);
 assert.throws(()=>change(done,A,{...add,title:'엔진-작업',paths:'other'}),/이력/);
 const tampered=structuredClone(done);
 Object.assign(tampered.tasks[0],{status:'open',owner:null,review:null,pr:null,head:null,result:null});
 assert.throws(()=>checkBoard(tampered),/서명/);
});
test('고유 번호·작성자·버전·중복 잠금·PR 전역 검증',()=>{
 for(const [field,v] of [['id',2],['owner',''],['version',0.5],['pr',-1],['author',null]]){
  const bad=structuredClone(review);bad.tasks[0][field]=v;
  assert.throws(()=>checkBoard(bad));
 }
 assert.throws(()=>checkBoard({...review,revision:4}));
 const other=change(change(review,A,{...add,title:'다른 작업',paths:'src/other'}),A,{...claim,id:2});
 for(const [pr,sha] of [[895,'b'.repeat(40)],[993,head]])
  assert.throws(()=>change(other,A,{...send,id:2,pr,head:sha}),/이미 사용/);
 other.tasks[1].paths=['src/game/file.js'];
 assert.throws(()=>checkBoard(other),/중복/);
});
test('검수 취소는 담당자만 가능하고 잠금은 유지',()=>{
 const cmd={action:'withdraw',id:1,version:3};
 assert.throws(()=>change(review,A,cmd));
 const out=change(review,B,cmd);
 assert.equal(out.tasks[0].status,'locked');
 assert.equal(out.tasks[0].owner,B);
 assert.equal(out.tasks[0].pr,null);
});
const meta={number:15,state:'open',base:{sha:head,repo:{full_name:'sky1856/Us-stock-chart'}},head:{sha:head},changed_files:101};
const files=Array.from({length:100},(_,i)=>({filename:'src/game/'+i}));
test('두 페이지와 이름 변경 전후 범위를 모두 대조',async()=>{
 const info=await inspectPR(15,async p=>p.endsWith('/15')?meta:p.endsWith('=1')?files:[
  {filename:'src/game/new',previous_filename:'src/elsewhere',status:'renamed'}]);
 assert.equal(info.paths.length,102);
 const store={read:async()=>({board:locked}),inspect:async()=>info};
 await assert.rejects(submit(store,B,send),/범위 밖/);
});
test('변경 목록 누락과 조회 중 커밋 변경 거절',async()=>{
 await assert.rejects(inspectPR(15,async p=>p.endsWith('/15')?meta:[]),/누락/);
 let reads=0;
 await assert.rejects(inspectPR(15,async p=>p.endsWith('/15')?
  {...meta,changed_files:100,head:{sha:reads++?'b'.repeat(40):head}}:files),/변경됐/);
});
test('최종 승인 직전에 파일 재대조',async()=>{
 let board=locked,paths=['src/game/a'];
 const store={read:async()=>({board}),inspect:async()=>({head,paths,base:head,digest:'c'.repeat(64)}),write:async(_,s)=>{board=JSON.parse(s)}};
 await submit(store,B,send);
 paths=['src/game/b'];
 await assert.rejects(submit(store,D,approve,key),/변경 목록/);
 paths=['src/game/a'];await submit(store,D,approve,key);
 assert.equal(board.tasks[0].status,'done');
});

import {engines,groupHistory,classify} from './engines.mjs';
const replies=JSON.parse(readFileSync(new URL('confirmations.json',import.meta.url)));
test('엔진별 이력 집계 및 역할 분리',()=>{
 const rows=groupHistory(history,replies);
 assert.equal(rows.length,history.length);
 for(const x of rows)assert.ok(Object.hasOwn(engines,x.engine));
 const x=rows.find(x=>x.pr===839);
 assert.equal(x.engine,'ai');assert.equal(x.developer,'GEMINI');assert.equal(x.owner,'CHOCO');
 assert.match(x.roles,/MUSE/);
 assert.equal(rows.find(t=>t.pr===895).engine,'integration');
 assert.equal(rows.find(t=>t.pr===759).engine,'cinema');
 assert.equal(rows.find(t=>t.pr===509).engine,'core');
 assert.equal(groupHistory([{...history.find(t=>t.pr===839),head}],replies)[0].developer,undefined);
});
test('엔진 선택에 관계없이 파일 잠금은 전체 적용',()=>{
 const added=change(locked,A,{...add,engine:'cinema',title:'영상 컷신 검사'});
 assert.equal(classify(added.tasks[1]),'cinema');
 assert.throws(()=>change(added,A,{...claim,id:2}),/겹칩니다/);
 assert.throws(()=>change(start,A,{...add,engine:'constructor'}),/분류/);
});
test('동일 HEAD·경로에서도 기준 커밋과 파일 변경을 확인',async()=>{
 let board=locked,base='b'.repeat(40),blob='1'.repeat(40);
 const lookup=async p=>p.endsWith('/895')?{...meta,number:895,changed_files:1,base:{...meta.base,sha:base}}:[{filename:'src/game/x',sha:blob,status:'modified'}];
 const store={read:async()=>({board}),inspect:n=>inspectPR(n,lookup),write:async(_,s)=>{board=JSON.parse(s)}};
 await submit(store,B,send);
 base='c'.repeat(40);await assert.rejects(submit(store,D,approve,key),/기준 커밋/);
 base='b'.repeat(40);blob='2'.repeat(40);
 await assert.rejects(submit(store,D,approve,key),/기준 커밋/);
 assert.equal(board.tasks[0].status,'review');
});

import {auditedReader,anchor,signingKey,successor} from './audit.mjs';
import {mkdtemp,rm,writeFile,chmod,symlink} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
async function temp(t){
 const dir=await mkdtemp(join(tmpdir(),'board-'));
 t.after(()=>rm(dir,{recursive:true,force:true}));
 return dir;
}
const completed=change(review,D,approve,undefined,key);
test('승인 삭제, 재개 및 동일 버전 변경 거부',()=>{
 assert.throws(()=>successor(completed,start));
 const edit=structuredClone(review);
 edit.tasks[0].version=5;edit.revision=5;
 assert.throws(()=>successor(completed,edit),/승인/);
 assert.throws(()=>successor(review,{...review,tasks:[{...review.tasks[0],title:'다른 제목'}]}),/버전/);
});
function fixture(){
 const a='1'.repeat(40),b='2'.repeat(40),c='3'.repeat(40);
 const boards={[anchor]:review,[a]:completed,[b]:start,[c]:completed};
 const parents={[a]:anchor,[b]:a,[c]:b};
 const mock={head:a,api:async path=>{
  const sha=path.slice(-40);
  if(path.includes('/branches/'))return {commit:{sha:mock.head}};
  if(path.includes('/git/'))return {sha,parents:[{sha:parents[sha]}]};
  return {sha,encoding:'base64',content:Buffer.from(JSON.stringify(boards[sha])).toString('base64')};
 }};
 return mock;
}
test('재시작 후 커밋 되돌리기 및 저장 응답 불일치 탐지',async t=>{
 const dir=await temp(t),f=fixture();
 const read=auditedReader(f.api,dir,start.dotPublicKey);
 const views=await Promise.all([read(),read()]);
 assert.deepEqual(views[1].board,completed);
 await assert.rejects(read(anchor),/저장 직후/);
 f.head=anchor;
 await assert.rejects(auditedReader(f.api,dir,start.dotPublicKey)(),/이력 단절/);
});
test('첫 조회에서 중간 승인 삭제 후 복구도 감지',async t=>{
 const f=fixture();f.head='3'.repeat(40);
 await assert.rejects(auditedReader(f.api,await temp(t),start.dotPublicKey)(),/삭제/);
});
test('운영 키 누락, 다른 키, 접근 권한 및 링크 검사',{skip:!process.getuid},async t=>{
 const path=join(await temp(t),'private');
 assert.equal(await signingKey(path,start.dotPublicKey),null);
 await writeFile(path,key.export({type:'pkcs8',format:'pem'}),{mode:0o600});
 assert.equal(await signingKey(path,null),null);
 assert.equal((await signingKey(path,start.dotPublicKey)).asymmetricKeyType,'ed25519');
 await assert.rejects(signingKey(path,generateKeyPairSync('ed25519').publicKey.export({type:'spki',format:'pem'})),/불일치/);
 await symlink(path,path+'.link');
 await assert.rejects(signingKey(path+'.link',start.dotPublicKey));
 await chmod(path,0o644);
 await assert.rejects(signingKey(path,start.dotPublicKey),/권한/);
});
