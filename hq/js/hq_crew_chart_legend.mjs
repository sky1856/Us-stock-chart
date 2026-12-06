/* Chart-only, long-only paper versions. Do not load into the production game without review. */
export const legendRules = Object.freeze({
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
export function judge(rows,i,key,position=false){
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
export function replayLegend(rows,key,{from=0,to=rows.length,capital=10000,fee=.0003,slippage=.0005}={}){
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
