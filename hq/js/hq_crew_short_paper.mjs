/* Four distinct 1–3-session crew paper rules. Not loaded by the live game. */
export const strategies = Object.freeze({
  rebound: {label:'급락 반등형', reason:'two_down_then_rebound'},
  breakout: {label:'단기 박스 돌파형', reason:'range_breakout'},
  engulfing: {label:'캔들 반전형', reason:'bullish_engulfing'},
  pullback: {label:'상승 추세 눌림목형', reason:'trend_pullback_resumes'}
});
export const ruleVersion = 'crew-short-daily-v1';
function avg(rows,i,p) {
  let sum=0; for(let j=i-p+1;j<=i;j++)sum+=rows[j].close;
  return sum/p;
}
function band(rows,a,b) {
  let lo=Infinity,hi=-Infinity;for(let j=a;j<=b;j++){lo=Math.min(lo,rows[j].low);hi=Math.max(hi,rows[j].high);}
  return {lo,hi};
}
export function entrySignal(rows,i,key) {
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
export function replay(rows,key,{from=0,to=rows.length,capital=10000,fee=.0003,slippage=.0005}={}) {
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
