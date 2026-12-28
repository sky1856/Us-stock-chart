import {engines,classify,groupHistory} from './engines.mjs';
import {keyPath} from './dot-key.mjs';
import {generateKeyPairSync} from 'node:crypto';
import {gh,inspectPR} from './github.mjs';
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {branch,file,empty,checkBoard,preview,submit,identity} from './board.mjs';

const demo=process.argv.includes('--demo');
const port=Number(process.env.PORT||4781);
const host='127.0.0.1:'+port;
const html=await readFile(new URL('index.html',import.meta.url));
const endpoint='repos/sky1856/Us-stock-chart/contents/'+file;
const load=async file=>JSON.parse(await readFile(new URL(file,import.meta.url),'utf8'));
const snapshot=await load('snapshot.json');
const history=groupHistory(await load('history.json'),await load('confirmations.json'));
if(!Array.isArray(history)||!history.length)throw Error('개발 이력 누락');
const actor=identity(demo?'demo':(await gh('user')).login,process.argv[2]);
let data=empty();
const keys=demo?generateKeyPairSync('ed25519'):null;
if(demo)data.dotPublicKey=keys.publicKey.export({type:'spki',format:'pem'});
const privateKey=actor.endsWith('/DOT')?(demo?keys.privateKey:await readFile(keyPath,'utf8').catch(()=>null)):null;
// The signing authority lives with reviewed code, never in the writable ledger.
const trusted=demo?data.dotPublicKey:await readFile(new URL('dot-public.pem',import.meta.url),'utf8').catch(e=>{
  if(e.code==='ENOENT')return null;
  throw e;
});
const store=demo?{
  async inspect(pr,t){return {head:pr.toString(16).padStart(40,'0'),paths:t.paths,base:'b'.repeat(40),digest:'d'.repeat(64)};},
  async read(){return {board:data,sha:data.revision};},
  async write(sha,content){
    if(sha!==data.revision)throw new Error('다른 작업자가 먼저 저장했습니다.');
    data=JSON.parse(content);
  }
 }:{
  inspect:pr=>inspectPR(pr),
  async read(){
    const r=await gh(endpoint+'?ref='+encodeURIComponent(branch));
    if(!r.sha||!r.content||r.encoding!=='base64')throw new Error('공유 목록을 읽을 수 없습니다.');
    const board=JSON.parse(Buffer.from(r.content,'base64').toString());
    if(board.dotPublicKey && board.dotPublicKey!==trusted)throw new Error('공개 키를 확인하고 최신 보드 코드를 사용하세요.');
    return {sha:r.sha,board:{...board,dotPublicKey:trusted}};
  },
  async write(sha,content,message){
    const record=JSON.parse(content);
    delete record.dotPublicKey;
    const bytes=JSON.stringify(record,null,2)+'\n';
    const r=await gh(endpoint,{branch,sha,message,content:Buffer.from(bytes).toString('base64')});
    if(!r.commit?.sha)throw new Error('저장 확인 실패. 새로고침하세요.');
  }
};
createServer(async(req,res)=>{
  const send=(status,value)=>{res.writeHead(status,{'Content-Type':'application/json; charset=utf-8'});res.end(JSON.stringify(value));};
  res.setHeader('Cache-Control','no-store');
  res.setHeader('Content-Security-Policy',"default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'");
  if(req.headers.host!==host)return send(403,{});
  if(req.url==='/'&&req.method==='GET'){
    res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'});return res.end(html);
  }
  if(req.url==='/history'&&req.method==='GET')return send(200,history);
  if(req.url!=='/board')return send(404,{});
  try{
    let board;
    if(req.method==='GET')board=(await store.read()).board;
    else if(req.method==='POST'&&req.headers.origin==='http://'+host&&req.headers['content-type']==='application/json'){
      let body='';
      req.setEncoding('utf8');
      for await(const chunk of req){
        body+=chunk;
        if(body.length>8192)return send(413,{error:'요청이 너무 깁니다.'});
      }
      const command=JSON.parse(body);
      if(command.action==='preview'){
        const current=checkBoard((await store.read()).board);
        return send(200,preview(current,history,command));
      }
      board=await submit(store,actor,command,privateKey,history);
    }else return send(403,{});
    send(200,{actor,snapshot,board:checkBoard(board),engines,groups:board.tasks.map(classify),demo,reviewer:!!privateKey&&!!board.dotPublicKey});
  }catch(e){send(409,{error:e.message});}
}).listen(port,'127.0.0.1',()=>console.log(actor,'http://'+host,demo?'DEMO':'GitHub'));
