import {spawn} from 'node:child_process';
import {once} from 'node:events';
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {Script} from 'node:vm';
test('HTTP demo: submit, return, resubmit, approve',async t=>{
 const port=14871;
 const p=spawn(process.execPath,['server.mjs','DOT','--demo'],{cwd:new URL('.',import.meta.url),env:{...process.env,PORT:String(port)}});
 t.after(()=>p.kill());
 await once(p.stdout,'data');
 const origin='http://127.0.0.1:'+port;
 const html=await (await fetch(origin)).text();
 new Script(html.split('<script>')[1].split('</script>')[0]);
 const url=origin+'/board';
 const send=async (body,from=origin)=>fetch(url,{method:'POST',headers:{origin:from,'content-type':'application/json'},body:JSON.stringify(body)});
 assert.equal((await send({},'https://example.org')).status,403);
 let task;
 for(const [action,status] of [['add','open'],['claim','locked'],['submit','review'],['return','locked'],['submit','review'],['approve','done']]){
  const res=await send({action,title:'메뉴',paths:'src/menu',version:task?.version,id:1,head:task?.head,pr:99999,result:'tested',note:'reviewed'});
  const reply=await res.json();
  assert.equal(res.status,200,reply.error);
  task=reply.board.tasks[0];
  assert.equal(task.status,status);
 }
 assert.ok(task.signature);
});
