/* Candidate for verified CLOSED GAME trades only. Never applies to research or to an estimate.
   The caller supplies already-verified rule evidence; never pass client form or chat content. */
export const bookRules = Object.freeze({
  ma:       {pct:5,  on:'profit', proof:'ma_aligned_entry'},
  ichimoku: {pct:6,  on:'profit', proof:'cloud_break_entry'},
  volume:   {pct:7,  on:'profit', proof:'volume_confirmed_breakout_entry'},
  rsi:      {pct:7,  on:'profit', proof:'rsi_rebound_entry'},
  vcp:      {pct:8,  on:'profit', proof:'vcp_contraction_breakout_entry'},
  wb:       {pct:9,  on:'profit', proof:'double_bottom_confirmed_entry'},
  elliott:  {pct:10, on:'profit', proof:'elliott_third_wave_confirmed_entry'},
  atr:      {pct:10, on:'loss',   proof:'atr_stop_exit'},
  kelly:    {pct:15, on:'loss',   proof:'kelly_limit_respected'},
  fg:       {pct:10, on:'profit', proof:'extreme_fear_rebound_entry'}
});
export const bookRuleVersion = 'game-book-effects-v1';
export function evaluateGameBookBonus(record,equipped) {
  const value=record?.baseGamePnl;
  if(!Number.isFinite(value)||!Number.isSafeInteger(Math.round(value*100))) throw Error('invalid baseGamePnl');
  const baseCents=Math.round(value*100);
  const no=reason=>({book:null,bonus:0,baseGamePnl:baseCents/100,adjustedGamePnl:baseCents/100,reason,bookRuleVersion});
  if(record.kind!=='closed_game_trade'||record.state!=='settled'||record.verified!==true)return no('not_verified_game_settlement');
  if(typeof record.strategyVersion!=='string'||!record.strategyVersion.trim()||!Array.isArray(record.evidence)||!Array.isArray(equipped))return no('missing_verified_evidence');
  if(baseCents===0)return no('zero_pnl');
  const set=new Set(equipped.filter(x=>typeof x==='string').slice(0,3));
  const proof=new Set(record.evidence.filter(x=>typeof x==='string'));
  const direction=baseCents>0?'profit':'loss';
  const best=Object.entries(bookRules).filter(([k,r])=>set.has(k)&&r.on===direction&&proof.has(r.proof)
       &&(k!=='fg'||(Number.isFinite(record.entryFearGreed)&&record.entryFearGreed>=0&&record.entryFearGreed<=30)))
    .sort((a,b)=>b[1].pct-a[1].pct||a[0].localeCompare(b[0]))[0];
  if(!best)return no('no_equipped_book_matches');
  const bonusCents=Math.round((Math.abs(baseCents)/100)*best[1].pct);
  if(!Number.isSafeInteger(baseCents+bonusCents))throw Error('adjusted pnl exceeds supported precision');
  return {book:best[0],bonus:bonusCents/100,baseGamePnl:baseCents/100,
    adjustedGamePnl:(baseCents+bonusCents)/100,reason:best[1].proof,bookRuleVersion};
}
