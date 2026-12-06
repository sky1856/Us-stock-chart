/* Research-only employee rotation. This module has no game-wallet or ranking dependency. */
export const employees=Object.freeze(['초코','수석 고문','운영팀장','개발팀장','디자이너','QA 팀장']);
export const strategyKeys=Object.freeze(['trend','swing','short_reversal','pullback','turtle55','vcp3']);
export function assignRound(round){
  if(!Number.isSafeInteger(round)||round<1)throw Error('invalid round');
  return employees.map((employee,i)=>Object.freeze({employee,strategy:strategyKeys[(i+(round-1)%6)%6]}));
}
function summarize(paths,initial){
  let peak=initial,maxDrawdown=0,endingEquity=initial;
  for(let i=0;i<paths[0].length;i++){
    endingEquity=paths.reduce((s,p)=>s+p[i],0);peak=Math.max(peak,endingEquity);
    maxDrawdown=Math.max(maxDrawdown,1-endingEquity/peak);
  }
  return {endingEquity,netReturn:endingEquity/initial-1,maxDrawdown};
}
export function replayEmployeeRound({round,scannerSha,sessionDays,symbols,series,initialUsd=10000,fee=.0003,slippage=.0005},providers){
  if(!/^[a-f0-9]{64}$/.test(scannerSha)||!Number.isFinite(initialUsd)||initialUsd<=0||!Number.isFinite(fee)||!Number.isFinite(slippage)||fee<0||fee>=1||slippage<0||slippage>=1)throw Error('invalid settings');
  if(!Array.isArray(symbols)||!symbols.length||symbols.length>20||new Set(symbols).size!==symbols.length||symbols.some(x=>!/^[A-Z0-9.-]{1,15}$/.test(x)))throw Error('invalid symbols');
  if(!Array.isArray(sessionDays)||sessionDays.length<2||sessionDays.some((d,i)=>!/^\d{4}-\d{2}-\d{2}$/.test(d)||(i&&d<=sessionDays[i-1])))throw Error('invalid calendar');
  const staffing=assignRound(round);const day0=sessionDays[0],dayN=sessionDays.at(-1);
  const input=symbols.map(symbol=>{
    const rows=series[symbol],from=rows?.findIndex(x=>x.date===day0),end=rows?.findIndex(x=>x.date===dayN);
    if(!Array.isArray(rows)||from<0||end<from||end-from+1!==sessionDays.length)throw Error('market period mismatch '+symbol);
    const prefix=rows.slice(0,end+1).map((raw,i)=>{
      if(!raw||!/^\d{4}-\d{2}-\d{2}$/.test(raw.date)||(i&&raw.date<=rows[i-1].date)||![raw.open,raw.high,raw.low,raw.close].every(v=>Number.isFinite(v)&&v>0)||raw.high<Math.max(raw.open,raw.close)||raw.low>Math.min(raw.open,raw.close))throw Error('invalid observation '+symbol);
      if(i>=from&&raw.date!==sessionDays[i-from])throw Error('unaligned sessions '+symbol);
      return Object.freeze({date:raw.date,open:raw.open,high:raw.high,low:raw.low,close:raw.close,volume:Number.isFinite(raw.volume)?raw.volume:null});
    });
    return {symbol,prefix,from,end};
  });
  const allocation=initialUsd/symbols.length, versions=Object.create(null);
  const results=staffing.map(({employee,strategy})=>{
    const p=providers[strategy];
    if(!p||typeof p.judge!=='function'||typeof p.version!=='string'||!p.version.trim())throw Error('strategy unavailable '+strategy);
    versions[strategy]=p.version;
    const paths=[],fills=[],decisions=[];
    for(const {symbol,prefix,from,end} of input){
      const path=[];let cash=allocation,qty=0,basis=0,pending=null,entryIdx=-1;
      for(let i=from;i<=end;i++){
        const r=prefix[i];
        if(pending?.side==='buy'){
          const price=r.open*(1+slippage);basis=cash;qty=cash/(price*(1+fee));cash=0;entryIdx=i;
          fills.push({...pending,fillDate:r.date,price,qty,fee:qty*price*fee});
        }else if(pending?.side==='sell'){
          const price=r.open*(1-slippage),cost=qty*price*fee;cash=qty*price-cost;
          fills.push({...pending,fillDate:r.date,price,qty,fee:cost,realizedNetPnl:cash-basis});
          qty=0;entryIdx=-1;
        }
        path.push(cash+qty*r.close);pending=null;
        const decision=p.judge(Object.freeze(prefix.slice(0,i+1)),{position:qty>0,entryIdx});
        if(!decision||!['buy','sell','hold'].includes(decision.side)||typeof decision.reason!=='string'||!decision.reason.trim())throw Error('invalid decision '+strategy);
        if((qty>0&&decision.side==='buy')||(qty===0&&decision.side==='sell'))throw Error('invalid position transition '+strategy);
        const entry={employee,strategy,symbol,version:p.version,decisionDate:r.date,side:decision.side,reason:decision.reason};
        decisions.push(entry);
        if(decision.side!=='hold'&&i<end)pending=entry;
      }
      paths.push(path);
    }
    return {employee,strategy,version:p.version,summary:summarize(paths,initialUsd),fills,decisions};
  });
  const baselinePaths=input.map(({prefix,from,end})=>{
    const q=allocation/(prefix[from].open*(1+slippage)*(1+fee));return prefix.slice(from,end+1).map(r=>q*r.close);
  });
  return {roundId:JSON.stringify([round,scannerSha,symbols,sessionDays,initialUsd,fee,slippage,versions]),assignment:staffing,from:day0,to:dayN,gameBuffApplied:false,results,baseline:{label:'매수 후 보유',...summarize(baselinePaths,initialUsd)}};
}
