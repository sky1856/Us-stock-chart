// Private operator preview only. Derives marks and counts from the same replay
// whose fill artifact is being previewed; never falls back to the game leaderboard.
const amount=n=>typeof n==='number'&&Number.isFinite(n);
const cents=n=>Math.round(n*100)/100;

export function buildCompetitionScorecard(replay,config){
 const {participants,initialUsd}=config;
 const symbols=[...new Set(config.symbols)].sort();
 const members=new Map(participants.map(p=>[p.id,{label:p.alias.trim(),rows:new Map(),buyCount:0,sellCount:0,realizedMicros:0}]));
 if(members.size!==participants.length||!symbols.length||!Number.isSafeInteger(initialUsd))throw Error('invalid_scorecard_scope');
 const budget=Math.floor(initialUsd*100/symbols.length)/100;
 for(const row of replay.summary){
  const m=members.get(row.participant);
  if(!m||!symbols.includes(row.symbol)||m.rows.has(row.symbol)||row.initialUsd!==budget||
      !Number.isSafeInteger(row.closingUnits)||row.closingUnits<0||!amount(row.realizedNetUsd)||
      !(row.closingEquityUsd===null||amount(row.closingEquityUsd)))
    throw Error('invalid_scorecard_mark');
  m.rows.set(row.symbol,row);
 }
 const fills=JSON.parse(new TextDecoder().decode(replay.fillBytes)).fills;
 if(!Array.isArray(fills)||fills.length!==replay.fillCount)throw Error('scorecard_fill_count_mismatch');
 for(const f of fills){
  const m=members.get(f.teamId);
  if(!m||!m.rows.has(f.symbol))throw Error('scorecard_fill_scope_mismatch');
  if(f.side==='buy')m.buyCount++;
  else if(f.side==='sell'&&Number.isSafeInteger(f.realizedPnlMicrosUsd)){
   m.sellCount++;m.realizedMicros+=f.realizedPnlMicrosUsd;
   if(!Number.isSafeInteger(m.realizedMicros))throw Error('scorecard_realized_overflow');
  }else throw Error('invalid_scorecard_fill');
 }
 const teams=[...members.values()].map(m=>{
  if(m.rows.size!==symbols.length)throw Error('incomplete_scorecard_symbol_scope');
  const rows=symbols.map(s=>m.rows.get(s));
  const realizedUsd=m.realizedMicros/1e6;
  const sumRealized=rows.reduce((s,r)=>s+r.realizedNetUsd,0);
  if(Math.abs(realizedUsd-sumRealized)>(m.buyCount+m.sellCount+1)/1e6)
   throw Error('scorecard_realized_mismatch');
  const known=rows.every(r=>r.closingEquityUsd!==null);
  // Include cents left unallocated when the starting budget is not divisible by symbol count.
  const finish=known?rows.reduce((s,r)=>s+r.closingEquityUsd,initialUsd-budget*symbols.length):null;
  const closingUsd=finish===null?null:cents(finish);
  return {team_name:m.label,buys:m.buyCount,sells:m.sellCount,realized_usd:cents(realizedUsd),
   ending_usd:closingUsd,return_pct:closingUsd===null?null:cents((closingUsd/initialUsd-1)*100)};
 });
 return {kind:'same_run_usd_preview',initial_usd:initialUsd,teams};
}
