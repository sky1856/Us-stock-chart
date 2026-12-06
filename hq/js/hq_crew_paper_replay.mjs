/* HQ AI crew: common 12-month paper replay. No wallet, ranking, or ledger writes.
   룰은 복사하지 않는다 — 닷 검증 단일 소스 두 모듈을 그대로 import 한다(2026-12-06 초코 본편 통합 PR #12).
   두 모듈의 최상위 avg 시그니처가 달라(단기 avg(rows,i,p) / 전설 avg(rows,from,to,key)) 한 전역에 이어붙이면
   단기 pullback 이 조용히 0체결이 된다 — 모듈 경계를 유지해야 한다. */
import * as shortRules from './hq_crew_short_paper.mjs';
import * as longRules from './hq_crew_chart_legend.mjs';
export const SYMBOLS=Object.freeze(['AAPL','MSFT','NVDA','QQQ']);
const initial=10000, fee=.0003, slippage=.0005;
const rules=Object.freeze([
 ['rebound','급락 반등','이틀 이상 급락 뒤 직전 고점을 되찾는 반등','단기'],
 ['breakout','단기 박스 돌파','직전 10거래일 좁은 박스의 고점을 종가로 돌파','단기'],
 ['engulfing','캔들 반전','양봉 몸통이 직전 음봉 몸통을 완전히 감싸는 반전','단기'],
 ['pullback','상승 추세 눌림목','상승하는 20일선 위에서 조정 후 재반등','단기'],
 ['turtle55','터틀 추세추종가','55일 고점 돌파, 20일 저점 이탈 시 청산','전설'],
 ['vcp3','VCP 압축 돌파가','세 차례 가격 압축과 거래량 감소 뒤 거래량을 동반한 돌파','전설']
]);
export function runCrewReplay(m){
 const dates=m?.dates;
 if(!Array.isArray(dates)||!dates.length||dates.length>20000||m.asOf!==dates.at(-1)||
   dates.some((d,i)=>typeof d!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(d)||(i&&d<=dates[i-1])))throw Error('calendar');
 const end=dates.at(-1), boundary=new Date(end+'T00:00:00Z');
 boundary.setUTCFullYear(boundary.getUTCFullYear()-1);
 const cutoff=boundary.toISOString().slice(0,10), from=dates.findIndex(d=>d>cutoff);
 if(from<55||dates.length-from<240)throw Error('period');
 const start=from-55;
 const bySymbol=SYMBOLS.map(t=>{
   const s=m.series?.[t];
   if(!Number.isInteger(s?.off)||s.off<0||s.off>start||s.lastReal!==end)throw Error('incomplete market');
   return dates.slice(start).map((date,k)=>{
     const i=start+k-s.off;
     const row={date,open:s.o?.[i],high:s.h?.[i],low:s.l?.[i],close:s.c?.[i],volume:s.v?.[i]};
     if(![row.open,row.high,row.low,row.close,row.volume].every(v=>Number.isFinite(v)&&v>0))
       throw Error('missing observed bar');
     return row;
   });
 });
 return {start:dates[from],end,sessions:dates.length-from,strategies:rules.map(([key,label,,type])=>{
   const trades=bySymbol.map((rows,i)=>{
     const cfg={from:55,capital:initial/SYMBOLS.length,fee,slippage};
     const out=type==='단기'?shortRules.replay(rows,key,cfg):longRules.replayLegend(rows,key,cfg);
     return {...out,symbol:SYMBOLS[i]};
   });
   return {key,label,type,trades,fills:trades.reduce((n,r)=>n+r.fills.length,0),
     realized:trades.reduce((n,r)=>n+r.fills.reduce((x,f)=>x+(f.netPnl??0),0),0),
     total:trades.reduce((n,r)=>n+r.endingEquity,0)-initial};
 })};
}
function render(){
 const root=document.querySelector('[data-crew-paper-replay]');
 if(!root||root.dataset.ready)return;
 root.dataset.ready='true';
 const node=(tag,value)=>{const e=document.createElement(tag);if(value)e.textContent=value;return e;};
 const btn=node('button','팀원 전략 12개월 돌리기');btn.type='button';btn.className='adm-b1';
 const status=node('p','AAPL · MSFT · NVDA · QQQ, 각 전략 동일 가상자금 $10,000. 수수료 0.03%·슬리피지 0.05%씩 반영합니다.');
 status.setAttribute('role','status');
 const list=node('ul'), entries=new Map();
 for(const [key,label,condition,type] of rules){
   const entry=node('li','['+type+'] '+label+' · '+condition);
   const result=node('span');entry.append(result);entries.set(key,result);list.append(entry);
 }
 root.append(status,btn,list);
 btn.addEventListener('click',async()=>{
   btn.disabled=true;
   try{
     const res=await fetch(new URL('../../scripts/data.js',import.meta.url),{cache:'no-cache',signal:AbortSignal.timeout(15000)});
     if(!res.ok)throw Error('market response');
     const data=(await res.text()).trim();
     if(!data.startsWith('window.MARKET=')||data.length>18000000)throw Error('market format');
     const out=runCrewReplay(JSON.parse(data.slice(14).replace(/;$/,'')));
     const usd=new Intl.NumberFormat('en-US',{style:'currency',currency:'USD',signDisplay:'exceptZero'});
     status.textContent=out.start+' ~ '+out.end+' · '+out.sessions+'거래일 · 종가 판단, 다음 실제 시가 체결. 정산·순위·게시판에는 반영하지 않습니다.';
     for(const row of out.strategies)entries.get(row.key).textContent=
       ' | 체결 '+row.fills+'건 · 실현 '+usd.format(row.realized)+' · 평가 포함 '+usd.format(row.total);
   }catch{
     for(const el of entries.values())el.textContent='';
     status.textContent='검색기에서 공통 12개월 실제 일봉을 확인하지 못했습니다. 임의 시세로 대신하지 않습니다.';
   }finally{btn.disabled=false;}
 });
}
if(typeof document!=='undefined')render();
