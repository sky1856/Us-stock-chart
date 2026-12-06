import {createHash} from 'node:crypto';
import {entrySignal} from '../../../hq/js/hq_crew_short_paper.mjs';
import {judge} from '../../../hq/js/hq_crew_chart_legend.mjs';

const hash=x=>createHash('sha256').update(x).digest('hex');
const DAY=/^\d{4}-\d{2}-\d{2}$/;
const fail=msg=>{throw new Error(msg)};
const num=x=>typeof x==='number'&&Number.isFinite(x)&&x>0;
const mean=a=>a.reduce((s,x)=>s+x,0)/a.length;
const strategies={
  'trend-v1':({close,sma20,held})=>close>sma20&&!held?['buy','above_sma20']:close<sma20&&held?['sell','below_sma20']:['hold','no_trend_change'],
  'pullback-v1':({close,sma20,change5,held})=>close>sma20&&change5<-.02&&!held?['buy','pullback_above_sma20']:held&&(close<sma20||change5>.03)?['sell','trend_break_or_rebound']:['hold','no_pullback_change'],
  'benchmark-v1':({held})=>held?['hold','benchmark_hold']:['buy','benchmark_entry']
};
const crewRules=Object.freeze({'crew-short-rebound-v1':'rebound','crew-short-breakout-v1':'breakout','crew-short-engulfing-v1':'engulfing','crew-short-pullback-v1':'pullback','turtle-style-long-55-20-v1':'turtle55','vcp-inspired-long-3-stage-v1':'vcp3'});
const dayOK=d=>typeof d==='string'&&DAY.test(d)&&Number.isFinite(Date.parse(d))&&new Date(d).toISOString().slice(0,10)===d;
export function parseMarket(raw){
  const source=(typeof raw==='string'?raw:new TextDecoder('utf-8',{fatal:true}).decode(raw)).trim();
  if(!source.startsWith('window.MARKET=')) fail('invalid_scanner_snapshot');
  return JSON.parse(source.slice(14).replace(/;$/,''));
}
export function collect(m,config,provenance){
  if(!Array.isArray(m?.dates)||!m.dates.length||m.dates.length>20000||m.asOf!==m.dates.at(-1)||
      m.dates.some((d,i)=>!dayOK(d)||(i>0&&d<=m.dates[i-1]))) fail('invalid_market_calendar');
  if(!config||!Array.isArray(config.participants)||config.participants.length<1||config.participants.length>20||
      !/^[A-Za-z0-9_-]{1,80}$/.test(config.simulationId??'')||
      !Array.isArray(config.symbols)||config.symbols.length<1||config.symbols.length>25||
      !Number.isSafeInteger(config.initialUsd)||config.initialUsd<100||config.initialUsd>1000000||
      ![config.feeBps,config.slippageBps].every(x=>Number.isInteger(x)&&x>=0&&x<=100)) fail('invalid_config');
  const first=m.dates.indexOf(config.from),last=m.dates.indexOf(config.to);
  if(first<0||last<=first||last-first>1300||!dayOK(config.to)) fail('invalid_period');
  const symbols=[...new Set(config.symbols)].sort();
  const people=config.participants.map(p=>{
    if(!p||typeof p.id!=='string'||!/^[A-Za-z0-9_-]{1,40}$/.test(p.id)||!(Object.hasOwn(strategies,p.strategy)||Object.hasOwn(crewRules,p.strategy))) fail('invalid_participant');
    return {id:p.id,strategy:p.strategy};
  }).sort((a,b)=>a.id<b.id?-1:1);
  if(people.length!==new Set(people.map(p=>p.id)).size) fail('duplicate_participant');
  const inputs=new Map(symbols.map(t=>{
    const s=m.series?.[t], meta=m.tickers?.find(x=>x?.t===t);
    if(typeof t!=='string'||!/^[A-Z][A-Z0-9.-]{0,14}$/.test(t)||!meta||meta.kind==='crypto'||s?.cal==='crypto'||
      !(Number.isInteger(meta.r)||t==='QQQ'||t==='NKE')||
      !Number.isInteger(s?.off)||s.off<0||!Array.isArray(s.c)||!Array.isArray(s.o)||!Array.isArray(s.v)||
      !dayOK(s.lastReal)) fail('unsupported_or_unverified_symbol');
    return [t,s];
  }));
  const spec={simulationId:config.simulationId,from:config.from,to:config.to,symbols,participants:people,
    initialUsd:config.initialUsd,feeBps:config.feeBps,slippageBps:config.slippageBps,currency:'USD',
    decisionClock:'market_close',executionClock:'next_session_open',universe:'explicit_fixed_symbols_from_snapshot'};
  const runId=hash(JSON.stringify({spec,provenance}));
  const decisions=[],fills=[],skipped=[],summary=[];
  for(const p of people){
    for(const symbol of symbols){
      const s=inputs.get(symbol), perSymbolBudget=Math.floor(spec.initialUsd*100/symbols.length)/100;
      let cash=perSymbolBudget, units=0, openCost=0, pending=null, markedClose=null, realizedNetUsd=0;
      let entryIndex=-1, signalLow=0;
      const rule=crewRules[p.strategy];
      const get=(k,i)=>i<s.off||m.dates[i]>s.lastReal?null:s[k][i-s.off];
      // Use only bars with positive observed volume and a corresponding price. No carry-forward.
      const observed=(k,i)=>num(get('v',i))&&num(get(k,i))?get(k,i):null;
      // Build a continuous, observed OHLCV prefix for the approved chart rules.
      // Reject gaps instead of silently shifting the next-session open.
      const begin=Math.max(0,first-55);
      const bars=rule?m.dates.slice(begin,last+1).map((date,j)=>{
        const i=begin+j, open=observed('o',i),high=observed('h',i),low=observed('l',i),close=observed('c',i),volume=observed('v',i);
        if(![open,high,low,close,volume].every(num)||high<Math.max(open,close)||low>Math.min(open,close))
          fail('missing_crew_market_bar');
        return {date,open,high,low,close,volume};
      }):null;
      if(rule&&first-begin<55)fail('insufficient_crew_history');
      for(let i=first;i<=last;i++){
        const session=m.dates[i];
        if(pending){
          const open=observed('o',i);
          if(open===null) skipped.push({decisionId:pending.id,session,reason:'missing_next_open'});
          else{
            const buy=pending.action==='buy';
            const simulatedPriceUsd=open*(1+(buy?1:-1)*spec.slippageBps/10000);
            const quantity=buy?Math.floor(cash/(simulatedPriceUsd*(1+spec.feeBps/10000))):units;
            if(quantity<1) skipped.push({decisionId:pending.id,session,reason:'insufficient_units_or_cash'});
            else{
              const value=quantity*simulatedPriceUsd, feeUsd=value*spec.feeBps/10000;
              const net=buy?null:value-feeUsd-openCost;
              const ret=buy?null:net/openCost;
              if(buy){openCost=value+feeUsd;cash-=openCost;units=quantity;entryIndex=i;signalLow=pending.features?.signalLow??0;}
              else{cash+=value-feeUsd;realizedNetUsd+=net;units=0;openCost=0;}
              fills.push({executionId:hash(pending.id+':open'),decisionId:pending.id,
                participant:p.id,strategy:p.strategy,symbol,side:pending.action,session,
                rawOpenUsd:open,simulatedPriceUsd,quantity,feeUsd,realizedNetUsd:net,realizedNetReturn:ret});
            }
          }
        }
        pending=null;
        markedClose=observed('c',i);
        const history=Array.from({length:20},(_,j)=>observed('c',i-19+j));
        const features=history.every(num)?{close:markedClose,sma20:mean(history),change5:markedClose/history[14]-1,held:units>0}:null;
        let action,reason;
        if(rule){
          const j=i-begin, held=units>0, here=bars[j];
          if(rule==='turtle55'||rule==='vcp3'){
            const d=judge(bars,j,rule,held);action=d.side;reason=d.reason;
          }else if(held){
            if(here.close<signalLow){action='sell';reason='signal_low_broken';}
            else if(i-entryIndex>=1){action='sell';reason='time_exit';}
            else{action='hold';reason='position_held';}
          }else{
            const d=entrySignal(bars,j,rule);action=d.enter?'buy':'hold';reason=d.reason;
          }
          Object.assign(features??{}, {signalLow:here.low});
        }else [action,reason]=features?strategies[p.strategy](features):['hold','missing_or_unwarmed_history'];
        const row={id:hash(JSON.stringify([runId,p.id,symbol,session])),participant:p.id,strategy:p.strategy,symbol,
          session,action,reason,features};
        decisions.push(row);
        if(action!=='hold'){
          if(i===last) skipped.push({decisionId:row.id,session:null,reason:'next_session_out_of_scope'});
          else pending=row;
        }
      }
      const equityUsd=units>0&&markedClose===null?null:cash+units*(markedClose??0);
      summary.push({participant:p.id,strategy:p.strategy,symbol,initialUsd:perSymbolBudget,
        closingUnits:units,closingEquityUsd:equityUsd,realizedNetUsd,
        unrealizedNetUsd:units===0?0:markedClose===null?null:units*markedClose-openCost,endingNetReturn:equityUsd===null?null:equityUsd/perSymbolBudget-1});
    }
  }
  return {manifest:{runId,spec,provenance,mode:'historical_paper',decisionCount:decisions.length,
    fillCount:fills.length,skippedCount:skipped.length},decisions,fills,skipped,summary};
}
