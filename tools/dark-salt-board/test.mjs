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
  const next=change(state,A,{...add,title:'관련 작업',paths:'SRC\\game/engine.js'});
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
 const store={read:async()=>({board:review}),head:async()=>'b'.repeat(40)};
 await assert.rejects(submit(store,D,approve,key),/PR이 변경/);
});
test('저장 실패를 성공으로 보고하지 않음',async()=>{
 await assert.rejects(submit({read:async()=>({board:b}),write:async()=>{throw Error('offline')}},B,claim),/offline/);
});
