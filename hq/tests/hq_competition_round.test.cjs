const {readFileSync}=require('node:fs');
const {join}=require('node:path');
const {runInNewContext}=require('node:vm');
const {test}=require('node:test');
const assert=require('node:assert/strict');
const src=readFileSync(join(__dirname,'../js/hq_competition_round.js'),'utf8');
class Element{
 constructor(){this.children=[];this.dataset={};this.isConnected=true;}
 append(...els){this.children.push(...els);}
 replaceChildren(...els){this.children=els;}
 addEventListener(_,fn){this.click=fn;}
 setAttribute(){}
 querySelector(){return this.children.find(e=>e.dataset.competitionRecord);}
}
test('hidden for guests, does not write on preview, after second click publishes exact round only',async()=>{
 const window={},unauthed=new Element(),authed=new Element(),requests=[];
 let user={is_anonymous:true,app_metadata:{}};
 const a='a'.repeat(64), b='b'.repeat(64);
 runInNewContext(src,{window,LIVE:{client:{auth:{getSession:async()=>({data:{session:{access_token:'test',user}}}),getUser:async()=>({data:{user}})}}},
  document:{createElement:()=>new Element()},AbortSignal,SB_URL:'https://test.local',SB_KEY:'public-test',
  fetch:async(_,req)=>{
   const payload=JSON.parse(req.body);requests.push(payload);
   return {ok:true,json:async()=>payload.action==='preview'?
    {status:'preview',run_id:a,manifest_sha256:b,fill_count:4,publishable:true,from:'2026-10-01',to:'2026-11-01',scorecard:{kind:'same_run_usd_preview',teams:[{team_name:'테스트 팀',buys:2,sells:2,realized_usd:14.25,return_pct:1.42}]}}:{status:'saved',inserted:4}};
  }});
 await window.hqMountCompetitionRound(unauthed);
 assert.equal(unauthed.children.length,0);assert.equal(requests.length,0);
 user={is_anonymous:false,app_metadata:{ckq_game_competition_admin:true}};
 await window.hqMountCompetitionRound(authed);
 const [title,picker,actions,status,score]=authed.children[0].children;
 const [button]=actions.children;
 assert.equal(title.textContent,'📒 체결 기록');
 assert.equal(picker.className,'adm-sim-per');
 assert.equal(status.className,'adm-note');
 assert.equal(button.textContent,'체결 미리보기');
 await button.click();
 assert.equal(score.hidden,false);assert.match(score.children[0].textContent,/게임 순위에는 미반영/);
 assert.match(score.children[1].children[0].textContent,/매수 2 \/ 매도 2/);
 assert.match(score.children[1].children[0].textContent,/1.42%/);
 assert.match(status.textContent,/체결 4건/);assert.deepEqual(requests,[{action:'preview',round:'chart_crew'}]);
 await button.click();
 assert.match(status.textContent,/4건 저장/);assert.deepEqual(requests[1],{action:'publish',run_id:a,manifest_sha256:b,round:'chart_crew'});
 picker.children[1].click();
 assert.equal(score.hidden,true);assert.equal(score.children.length,0);
 await button.click();
 assert.deepEqual(requests[2],{action:'preview',round:'chart_crew_2y'});
 picker.children[4].click();
 await button.click();
 assert.deepEqual(requests[3],{action:'preview'});
 await button.click();
 assert.deepEqual(requests[4],{action:'publish',run_id:a,manifest_sha256:b});
});

test('only the existing admin view offers a separate sign-in, without sending a request',async()=>{
 const created=[],panel=new Element(),window={sessionStorage:{},supabase:{createClient:(_url,_key,opt)=>{
  created.push(opt.auth);return {auth:{getSession:async()=>({data:{session:null}})}};
 }}};
 runInNewContext(src,{window,shopIsAdmin:()=>true,document:{createElement:()=>new Element()},
  SB_URL:'https://test.local',SB_KEY:'public-test'});
 await window.hqMountCompetitionRound(panel);
 assert.equal(created.length,1);assert.equal(created[0].storageKey,'ckq-hq-competition-owner-v1');
 assert.equal(panel.children[0].children[0].textContent,'기록형 시뮬 · 관리자 인증');
 assert.equal(panel.children[0].children[1].children[1].type,'password');
});
