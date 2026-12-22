export const VERIFICATION_LEVELS=Object.freeze(['module-qa','main-integration','real-device']);
export const RECEIPT_LEDGER_CAP=1000;
const ID=/^[a-z][a-z0-9_]{0,47}$/,EVENT=/^[A-Za-z0-9][A-Za-z0-9_-]{2,63}$/;
function snap(v,d=0,seen=new Set()){if(v===null||typeof v==='string'||typeof v==='boolean')return v;if(typeof v==='number')return Number.isFinite(v)?v:undefined;if(typeof v!=='object'||d>9||seen.has(v))return undefined;seen.add(v);let out;if(Array.isArray(v)){if(Object.keys(v).length!==v.length){seen.delete(v);return undefined;}out=[];for(let i=0;i<v.length;i++){const ds=Object.getOwnPropertyDescriptor(v,i);if(!ds||!('value'in ds)){seen.delete(v);return undefined;}const x=snap(ds.value,d+1,seen);if(x===undefined){seen.delete(v);return undefined;}out.push(x);}}else{const p=Object.getPrototypeOf(v);if(p!==Object.prototype&&p!==null){seen.delete(v);return undefined;}out={};for(const k of Object.keys(v)){const ds=Object.getOwnPropertyDescriptor(v,k);if(!ds||!('value'in ds)){seen.delete(v);return undefined;}const x=snap(ds.value,d+1,seen);if(x===undefined){seen.delete(v);return undefined;}out[k]=x;}}seen.delete(v);return out;}
const isInt=(v,a,b)=>Number.isSafeInteger(v)&&v>=a&&v<=b;
const isKo=v=>typeof v==='string'&&/[가-힣]/.test(v)&&!/\d/.test(v)&&v.length<=40;
function ledger(raw,prefix){if(!Array.isArray(raw)||raw.length>RECEIPT_LEDGER_CAP)return null;if(new Set(raw).size!==raw.length)return null;const own=[];for(const r of raw){if(typeof r!=='string'||r.length>180)return null;if(r.startsWith(prefix))own.push(r);}return own;}
// NNN8 경매 시세·입찰 — 순수 로직. 숫자는 테스트 가설, 본편·실기기 미검증.
export const AUCTION_ITEMS=Object.freeze([
 ['copper_ore','구리 광석',40],['healing_herb','회복 약초',25],['river_fish','강물고기',30],
 ['obsidian_ore','흑요석 광석',220],['desert_relic','사막 유물',1500],['void_petal','공허 꽃잎',900],
 ['starmetal_ore','별철 광석',2400],['abyss_fish','심연 물고기',1100],['goddess_blessing','여신 축복서',3000],
 ['sand_titan_core','모래 거신 핵',8000],['void_emperor_seal','공허 황제 인장',20000],['blood_lord_relic','아즈고라스 유물',12000],
].map(([id,name,basePrice])=>Object.freeze({id,name,basePrice})));
export function validateCatalog(raw=AUCTION_ITEMS){
 const c=snap(raw);if(!Array.isArray(c)||c.length!==12)return{ok:false,reason:'catalog-shape'};
 const ids=new Set();
 for(const x of c){if(!x||!ID.test(x.id)||ids.has(x.id)||!isKo(x.name)||!isInt(x.basePrice,1,10000000))return{ok:false,reason:'item'};ids.add(x.id);}
 return{ok:true,count:12};
}
export const getAuctionItem=id=>AUCTION_ITEMS.find(x=>x.id===id)||null;
const fail=(reason,extra={})=>({ok:false,reason,silverCost:0,...extra});
export function planPrice(raw){
 const x=snap(raw);if(!x||typeof x!=='object'||Array.isArray(x))return fail('invalid-input');
 const item=getAuctionItem(x.itemId);if(!item)return fail('unknown-item');
 if(!Array.isArray(x.history)||x.history.length>90||!isInt(x.demandBps,0,20000)||!isInt(x.supplyBps,0,20000))return fail('invalid-input');
 const days=new Set(),prices=[];
 for(const h of x.history){
  if(!h||typeof h!=='object'||!isInt(h.day,0,100000)||!isInt(h.price,1,item.basePrice*10)||days.has(h.day))return fail('history-shape');
  days.add(h.day);prices.push(h.price);
 }
 prices.sort((a,b)=>a-b);
 const median=prices.length?prices[Math.floor(prices.length/2)]:item.basePrice;
 const pressureBps=10000+Math.floor((x.demandBps-x.supplyBps)/2);
 const rawPrice=Math.floor(median*pressureBps/10000);
 const floor=Math.ceil(item.basePrice/2),ceil=item.basePrice*2;
 const price=Math.max(floor,Math.min(ceil,rawPrice));
 const trend=prices.length<2?'flat':(prices[prices.length-1]>prices[0]?'up':prices[prices.length-1]<prices[0]?'down':'flat');
 return{ok:true,itemId:item.id,basePrice:item.basePrice,median,price,floor,ceil,trend,silverCost:0};
}
export function minNextBid(currentBid){
 if(!isInt(currentBid,0,100000000))return null;
 return currentBid===0?1:currentBid+Math.max(1,Math.ceil(currentBid*0.05));
}
export function planBid(raw){
 const x=snap(raw);if(!x||typeof x!=='object'||Array.isArray(x))return fail('invalid-input');
 if('receiptId'in x)return fail('external-receipt');
 const item=getAuctionItem(x.itemId);if(!item)return fail('unknown-item');
 if(!isInt(x.currentBid,0,100000000)||!isInt(x.bidSilver,1,100000000)||!isInt(x.silver,0,Number.MAX_SAFE_INTEGER)||
    !isInt(x.nowMs,0,Number.MAX_SAFE_INTEGER)||!isInt(x.endsAtMs,0,Number.MAX_SAFE_INTEGER)||!EVENT.test(x.eventId||''))return fail('invalid-input');
 const own=ledger(x.receipts,'auction_bid:');if(!own)return fail('receipt-ledger');
 const receipt=`auction_bid:${x.eventId}:${item.id}:${x.bidSilver}`;
 for(const r of own){const m=/^auction_bid:([A-Za-z0-9_-]+):([a-z_]+):(\d+)$/.exec(r);if(!m)return fail('receipt-forged');
  if(m[1]===x.eventId)return r===receipt?{ok:true,duplicate:true,silverCost:0,receiptId:receipt}:fail('event-reuse');}
 if(x.nowMs>=x.endsAtMs)return fail('auction-ended');
 const minBid=minNextBid(x.currentBid);
 if(x.bidSilver<minBid)return fail('bid-too-low',{minBid});
 if(x.silver<x.bidSilver)return fail('insufficient-silver',{silverCost:x.bidSilver});
 if(x.receipts.length>=RECEIPT_LEDGER_CAP)return fail('save-capacity');
 const extended=x.endsAtMs-x.nowMs<60000;
 return{ok:true,duplicate:false,itemId:item.id,bidSilver:x.bidSilver,silverCost:x.bidSilver,
  escrowSilver:x.bidSilver,nextSilver:x.silver-x.bidSilver,minBid,
  endsAtMs:extended?x.nowMs+60000:x.endsAtMs,extended,receiptId:receipt,
  atomicSave:'escrow, bid and receipt must be saved atomically'};
}
export function planSettleAuction(raw){
 const x=snap(raw);if(!x||typeof x!=='object'||Array.isArray(x))return fail('invalid-input',{sellerPayout:0});
 if('receiptId'in x)return fail('external-receipt',{sellerPayout:0});
 const item=getAuctionItem(x.itemId);if(!item||!EVENT.test(x.eventId||'')||!isInt(x.winningBid,1,100000000))return fail('invalid-input',{sellerPayout:0});
 if(!Array.isArray(x.records)||x.records.some(r=>typeof r!=='string'))return fail('invalid-records',{sellerPayout:0});
 const need=`auction_won:${x.eventId}:${item.id}:${x.winningBid}`;
 if(!x.records.includes(need))return fail('win-record-missing',{sellerPayout:0,requiresRecord:need});
 const own=ledger(x.receipts,'auction_settle:');if(!own)return fail('receipt-ledger',{sellerPayout:0});
 const receipt=`auction_settle:${x.eventId}:${item.id}`;
 for(const r of own){const m=/^auction_settle:([A-Za-z0-9_-]+):([a-z_]+)$/.exec(r);if(!m)return fail('receipt-forged',{sellerPayout:0});
  if(m[1]===x.eventId)return r===receipt?{ok:true,duplicate:true,sellerPayout:0,fee:0,receiptId:receipt}:fail('event-reuse',{sellerPayout:0});}
 if(x.receipts.length>=RECEIPT_LEDGER_CAP)return fail('save-capacity',{sellerPayout:0});
 const fee=Math.floor(x.winningBid*0.05);
 return{ok:true,duplicate:false,itemId:item.id,winningBid:x.winningBid,fee,sellerPayout:x.winningBid-fee,
  silverCost:0,receiptId:receipt,grantsRecord:null,atomicSave:'item transfer, payout and receipt must be saved atomically'};
}
