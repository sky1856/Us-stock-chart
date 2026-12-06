/* HQ AI crew: common 12-month paper replay. No wallet, ranking, or ledger writes. */
const shortRules=(()=>{
const strategies = Object.freeze({
  rebound: {label:'급락 반등형', reason:'two_down_then_rebound'},
  breakout: {label:'단기 박스 돌파형', reason:'range_breakout'},
  engulfing: {label:'캔들 반전형', reason:'bullish_engulfing'},
  pullback: {label:'상승 추세 눌림목형', reason:'trend_pullback_resumes'}
});
const ruleVersion = 'crew-short-daily-v1';
function avg(rows,i,p) {
  let sum=0; for(let j=i-p+1;j<=i;j++)sum+=rows[j].close;
  return sum/p;
}
function band(rows,a,b) {
  let lo=Infinity,hi=-Infinity;for(let j=a;j<=b;j++){lo=Math.min(lo,rows[j].low);hi=Math.max(hi,rows[j].high);}
  return {lo,hi};
}
function entrySignal(rows,i,key) {
  if(!Object.hasOwn(strategies,key)) throw Error('unknown short strategy');
  const floor={rebound:3,breakout:10,engulfing:1,pullback:24}[key];
  if(i<floor) return {enter:false, reason:'insufficient_history'};
  const now=rows[i],p=rows[i-1],p2=rows[i-2];
  let enter=false;
  if(key==='rebound') enter=p.close<p2.close&&p2.close<rows[i-3].close&&p.close<=rows[i-3].close*.97&&now.close>p.high&&now.close>now.open;
  else if(key==='breakout') {const x=band(rows,i-10,i-1);enter=(x.hi-x.lo)/x.lo<=.08&&now.close>x.hi;}
  else if(key==='engulfing') enter=p.close<p.open&&now.close>now.open&&now.open<=p.close&&now.close>=p.open;
  else enter=avg(rows,i,20)>avg(rows,i-5,20)&&now.close>avg(rows,i,20)&&p.close<p2.close&&p2.close<rows[i-3].close&&now.close>p.close&&now.close<=band(rows,i-10,i-1).hi;
  return {enter,reason:enter?strategies[key].reason:'entry_condition_not_met'};
}
function replay(rows,key,{from=0,to=rows.length,capital=10000,fee=.0003,slippage=.0005}={}) {
  if(!Object.hasOwn(strategies,key))throw Error('unknown short strategy');
  if(!Number.isInteger(from)||!Number.isInteger(to)||from<0||to>rows.length||from>=to||![capital,fee,slippage].every(Number.isFinite)||!(capital>0)||fee<0||fee>=1||slippage<0||slippage>=1)throw Error('invalid replay bounds');
  for(let i=0;i<to;i++){
    const r=rows[i];
    if(!r||!/^\d{4}-\d{2}-\d{2}$/.test(r.date)||(i&&r.date<=rows[i-1].date)||![r.open,r.high,r.low,r.close].every(v=>Number.isFinite(v)&&v>0)||r.high<Math.max(r.open,r.close)||r.low>Math.min(r.open,r.close))throw Error('invalid or missing daily bar');
  }
  let cash=capital, pos=null, order=null; const decisions=[], fills=[];
  for(let i=from;i<to;i++){
    const r=rows[i];
    if(order){
      if(order.side==='buy'){
        const price=r.open*(1+slippage), units=cash/(price*(1+fee)), charge=price*units*fee;
        pos={entry:i,units,basis:cash,signalLow:order.signalLow};cash=0;
        fills.push({side:'buy',decisionDate:order.date,fillDate:r.date,observedOpen:r.open,price,units,fee:charge,reason:order.reason,ruleVersion});
      }else{
        const price=r.open*(1-slippage), charge=price*pos.units*fee;
        cash=price*pos.units-charge;
        fills.push({side:'sell',decisionDate:order.date,fillDate:r.date,observedOpen:r.open,price,units:pos.units,fee:charge,netPnl:cash-pos.basis,holdingSessions:i-pos.entry+1,reason:order.reason,ruleVersion});
        pos=null;
      }
      order=null;
    }
    const signal=pos
      ? {side:r.close<pos.signalLow||i-pos.entry>=1?'sell':'hold', reason:r.close<pos.signalLow?'signal_low_broken':i-pos.entry>=1?'time_exit':'position_held'}
      : (()=>{const e=entrySignal(rows,i,key);return {side:e.enter?'buy':'hold',reason:e.reason};})();
    decisions.push({...signal,date:r.date,ruleVersion});
    if(signal.side!=='hold')order={...signal,date:r.date,signalLow:r.low};
  }
  return {decisions,fills,endingEquity:cash+(pos?pos.units*rows[to-1].close:0),openPosition:!!pos,unfilled:order?{side:order.side,date:order.date,reason:order.reason}:null};
}

return {strategies,replay};
})();
const longRules=(()=>{
const legendRules = Object.freeze({
  turtle55: Object.freeze({label:'터틀 추세추종가',version:'turtle-style-long-55-20-v1',minBars:55,usesVolume:false}),
  vcp3: Object.freeze({label:'VCP 압축 돌파가',version:'vcp-inspired-long-3-stage-v1',minBars:24,usesVolume:true})
});
function span(rows,from,to){
  let high=-Infinity,low=Infinity;
  for(let j=from;j<=to;j++){high=Math.max(high,rows[j].high);low=Math.min(low,rows[j].low);}
  return {high,low,width:(high-low)/low};
}
function avg(rows,from,to,key){
  let sum=0;for(let j=from;j<=to;j++){const n=rows[j][key];if(!Number.isFinite(n)||n<=0)return null;sum+=n;}
  return sum/(to-from+1);
}
function judge(rows,i,key,position=false){
  if(!Object.hasOwn(legendRules,key))throw Error('unknown legend rule');
  const rule=legendRules[key],out=(side,reason)=>({side,reason,version:rule.version,decisionDate:rows[i].date});
  if(i<rule.minBars)return out('hold','insufficient_history');
  const c=rows[i].close;
  if(key==='turtle55'){
    const hi=span(rows,i-55,i-1).high,lo=span(rows,i-20,i-1).low;
    return position?(c<lo?out('sell','prior_20_low_broken'):out('hold','trend_held')):(c>hi?out('buy','prior_55_high_broken'):out('hold','breakout_not_confirmed'));
  }
  const ma20=avg(rows,i-19,i,'close');
  if(position)return c<ma20?out('sell','close_below_ma20'):out('hold','position_held');
  const first=span(rows,i-24,i-17),middle=span(rows,i-16,i-9),recent=span(rows,i-8,i-1);
  const volFirst=avg(rows,i-24,i-17,'volume'),volRecent=avg(rows,i-8,i-1,'volume');
  if(volFirst===null||volRecent===null||!Number.isFinite(rows[i].volume)||rows[i].volume<=0)return out('hold','volume_history_unavailable');
  const contracted=first.width>0&&middle.width>0&&middle.width<=first.width*.85&&recent.width<=middle.width*.85;
  if(!contracted||volRecent>volFirst*.8)return out('hold','contraction_not_confirmed');
  return c>recent.high&&c>ma20&&rows[i].volume>=volRecent*1.3?out('buy','three_stage_contraction_breakout'):out('hold','breakout_not_confirmed');
}
function replayLegend(rows,key,{from=0,to=rows.length,capital=10000,fee=.0003,slippage=.0005}={}){
  if(!Object.hasOwn(legendRules,key)||!Number.isInteger(from)||!Number.isInteger(to)||from<0||to>rows.length||from>=to||![capital,fee,slippage].every(Number.isFinite)||capital<=0||fee<0||fee>=1||slippage<0||slippage>=1)throw Error('invalid replay options');
  for(let i=0;i<to;i++){
    const r=rows[i];if(!r||!/^\d{4}-\d{2}-\d{2}$/.test(r.date)||(i>0&&r.date<=rows[i-1].date)||![r.open,r.high,r.low,r.close].every(v=>Number.isFinite(v)&&v>0)||r.high<Math.max(r.open,r.close)||r.low>Math.min(r.open,r.close))throw Error('invalid or missing daily bar');
  }
  let cash=capital,units=0,basis=0,order=null,peak=capital,maxDrawdown=0,equity=capital;
  const fills=[],decisions=[];
  for(let i=from;i<to;i++){
    const r=rows[i];
    if(order?.side==='buy'){
      basis=cash;const fillPrice=r.open*(1+slippage);
      units=basis/(fillPrice*(1+fee));cash=0;
      fills.push({...order,fillDate:r.date,observedOpen:r.open,fillPrice,units,fee:units*fillPrice*fee});
    }else if(order?.side==='sell'){
      const fillPrice=r.open*(1-slippage),charge=units*fillPrice*fee;cash=units*fillPrice-charge;
      fills.push({...order,fillDate:r.date,observedOpen:r.open,fillPrice,units,fee:charge,netPnl:cash-basis});
      units=0;basis=0;
    }
    equity=cash+units*r.close;peak=Math.max(peak,equity);maxDrawdown=Math.max(maxDrawdown,1-equity/peak);
    const d=judge(rows,i,key,units>0);decisions.push(d);order=d.side==='hold'?null:d;
  }
  return {key,decisions,fills,endingEquity:equity,maxDrawdown,openPosition:units>0,unfilled:order,gameBuffApplied:false};
}

return {legendRules,replayLegend};
})();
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
