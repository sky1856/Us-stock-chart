// Trusted provider only. The caller must serialize and persist each player's state
// and supply the same private market snapshot and server time for the whole round.
import {DAY_MS, ROUND_DAYS} from './ckq_blind_round_market.mjs';
const knownId = /^[A-Za-z0-9_-]{1,80}$/;
const maxOrders = 240;
const price = x => {
  const cents = Math.round(x*100);
  if (!Number.isSafeInteger(cents) || cents<1 || cents>100_000_000) throw Error('invalid market price');
  return cents;
};
export function newAccount(stakeCents){
  if (!Number.isSafeInteger(stakeCents)||stakeCents<1||stakeCents>100_000_000) throw Error('invalid stake');
  return {cashCents:stakeCents,positions:{},orders:[]};
}
function clock(start, now) {
  if (!Number.isSafeInteger(start)||!Number.isSafeInteger(now)) throw Error('invalid clock');
  return Math.min(ROUND_DAYS, Math.floor((now-start)/DAY_MS));
}
export function reconcileAccount(state, round, start, now){
  const d=clock(start,now), next=structuredClone(state);
  for (const order of next.orders){
    if(order.status!=='pending'||order.day>d+1||d<0)continue;
    const row=round.symbols.find(x=>x.alias===order.alias);
    const px=price(row?.candles[order.day-1]?.open), amt=order.qty*px;
    const held=next.positions[order.alias]||0;
    if(order.side==='buy'&&amt<=next.cashCents){
      next.cashCents-=amt;
      next.positions[order.alias]=held+order.qty;
    }else if(order.side==='sell'&&order.qty<=held){
      next.cashCents+=amt;
      if(held===order.qty)delete next.positions[order.alias];
      else next.positions[order.alias]=held-order.qty;
    }else{
      order.status='rejected';
      order.reason=order.side==='buy'?'insufficient_cash':'insufficient_shares';
      continue;
    }
    order.status='filled';order.fillPriceCents=px;
  }
  return next;
}
export function reserveOrder(state,round,start,now,input){
  const next=reconcileAccount(state,round,start,now), d=clock(start,now);
  const {id,alias,side,qty}=input??{};
  if(typeof id!=='string'||!knownId.test(id)||typeof alias!=='string'||!round.symbols.some(x=>x.alias===alias)
    ||!['buy','sell'].includes(side)||!Number.isSafeInteger(qty)||qty<1||qty>100_000) throw Error('invalid order');
  const prev=next.orders.find(x=>x.id===id);
  if(prev){
    if(prev.alias!==alias||prev.side!==side||prev.qty!==qty)throw Error('order id conflict');
    return next;
  }
  if(d<0||d>=ROUND_DAYS-1)throw Error('round not accepting orders');
  if(next.orders.length>=maxOrders)throw Error('order limit reached');
  next.orders.push({id,alias,side,qty,day:d+2,status:'pending'});
  return next;
}
export function cancelOrder(state,round,start,now,id){
  const next=reconcileAccount(state,round,start,now);
  const row=next.orders.find(x=>x.id===id);
  if (!row || !['pending','cancelled'].includes(row.status)) throw Error('order cannot be cancelled');
  row.status='cancelled';
  return next;
}
export function endingValueCents(state,round,start,now){
  if(clock(start,now)!==ROUND_DAYS)throw Error('round still running');
  const {cashCents,positions}=reconcileAccount(state,round,start,now);
  const value=cashCents+Object.entries(positions).reduce((sum,[alias,qty])=>
    sum+qty*price(round.symbols.find(x=>x.alias===alias)?.candles[ROUND_DAYS-1]?.close),0);
  if(!Number.isSafeInteger(value))throw Error('invalid ending value');
  return value;
}
