// EEE3 act1_bag_quickslot_v48.js — 3단 가방 필터·포션 퀵슬롯·장비 비교 툴팁 순수 로직 (신규, 본편 미연결)
// 숫자·규격은 테스트 가설. DOM/Math.random 없음. 오염 입력 fail-closed(descriptor 스냅샷, getter 미실행).
export const VERIFICATION_LEVELS = Object.freeze({ module: 'module-qa', integration: 'unverified', device: 'unverified' });
export const BAG_FILTERS = Object.freeze(['all','weapon','armor','accessory','consumable','material','quest']);
export const BAG_SORTS = Object.freeze(['grade','level','name','recent']);
export const GRADES = Object.freeze(['common','rare','epic','legendary']);
export const QUICK_SLOTS = 4;
export const POTION_KINDS = Object.freeze(['hp','mp','antidote','buff']);
const GRADE_RANK = { common:1, rare:2, epic:3, legendary:4 };
const STATS = Object.freeze(['atk','def','hp','mp','crit','speed']);
const MAX_ITEMS = 200, MAX_STAT = 100000, MAX_COUNT = 9999;

function snap(v, depth=0){
  if(depth>6) return undefined;
  if(v===null||typeof v==='number'||typeof v==='string'||typeof v==='boolean') return v;
  if(Array.isArray(v)){
    if(v.length>MAX_ITEMS) return undefined;
    const out=[];
    for(let i=0;i<v.length;i++){
      const d=Object.getOwnPropertyDescriptor(v,i);
      if(!d||!('value' in d)) return undefined; // sparse/accessor 거부
      const s=snap(d.value,depth+1); if(s===undefined&&d.value!==undefined) return undefined;
      out.push(s);
    }
    return out;
  }
  if(typeof v==='object'){
    const out={};
    for(const k of Object.getOwnPropertyNames(v)){
      const d=Object.getOwnPropertyDescriptor(v,k);
      if(!d||!('value' in d)) return undefined; // getter 미실행 거부
      const s=snap(d.value,depth+1); if(s===undefined&&d.value!==undefined) return undefined;
      out[k]=s;
    }
    return out;
  }
  return undefined;
}
const isInt=(n,a,b)=>Number.isSafeInteger(n)&&n>=a&&n<=b;
const isId=s=>typeof s==='string'&&/^[a-z][a-z0-9_]{1,40}$/.test(s);
const isKo=s=>typeof s==='string'&&s.length>=1&&s.length<=30&&/[가-힣]/.test(s)&&!/^[0-9]+$/.test(s);

export function validateItem(raw){
  const it=snap(raw); if(!it||typeof it!=='object'||Array.isArray(it)) return {ok:false,reason:'shape'};
  if(!isId(it.id)||!isKo(it.name)) return {ok:false,reason:'id-name'};
  if(!BAG_FILTERS.slice(1).includes(it.category)) return {ok:false,reason:'category'};
  if(!GRADES.includes(it.grade)) return {ok:false,reason:'grade'};
  if(!isInt(it.level,1,60)||!isInt(it.count,1,MAX_COUNT)) return {ok:false,reason:'level-count'};
  if(it.category==='consumable'&&!POTION_KINDS.includes(it.potionKind)) return {ok:false,reason:'potion-kind'};
  if(it.category!=='consumable'&&it.potionKind!==undefined) return {ok:false,reason:'potion-kind-mismatch'};
  if(it.stats!==undefined){
    if(!it.stats||typeof it.stats!=='object'||Array.isArray(it.stats)) return {ok:false,reason:'stats'};
    for(const [k,v] of Object.entries(it.stats)){
      if(!STATS.includes(k)||!isInt(v,-MAX_STAT,MAX_STAT)) return {ok:false,reason:'stat-value'};
    }
  }
  if(it.slot!==undefined&&!isId(it.slot)) return {ok:false,reason:'slot'};
  if(it.acquiredAt!==undefined&&!isInt(it.acquiredAt,0,Number.MAX_SAFE_INTEGER)) return {ok:false,reason:'acquired'};
  return {ok:true,item:it};
}

export function planBagView(raw){
  const input=snap(raw); if(!input||typeof input!=='object') return {ok:false,reason:'shape'};
  const {items,filter='all',sort='grade',search=''} = input;
  if(!Array.isArray(items)||items.length>MAX_ITEMS) return {ok:false,reason:'items'};
  if(!BAG_FILTERS.includes(filter)||!BAG_SORTS.includes(sort)) return {ok:false,reason:'filter-sort'};
  if(typeof search!=='string'||search.length>30) return {ok:false,reason:'search'};
  const seen=new Set(), valid=[];
  for(const rawItem of items){
    const v=validateItem(rawItem); if(!v.ok) return {ok:false,reason:'item:'+v.reason};
    if(seen.has(v.item.id)) return {ok:false,reason:'duplicate-id'};
    seen.add(v.item.id); valid.push(v.item);
  }
  let view=valid.filter(it=>(filter==='all'||it.category===filter)&&(!search||it.name.includes(search)));
  const by={
    grade:(a,b)=>GRADE_RANK[b.grade]-GRADE_RANK[a.grade]||b.level-a.level||a.name.localeCompare(b.name,'ko'),
    level:(a,b)=>b.level-a.level||GRADE_RANK[b.grade]-GRADE_RANK[a.grade],
    name:(a,b)=>a.name.localeCompare(b.name,'ko'),
    recent:(a,b)=>(b.acquiredAt||0)-(a.acquiredAt||0),
  };
  view=[...view].sort(by[sort]);
  const counts={}; for(const f of BAG_FILTERS) counts[f]=f==='all'?valid.length:valid.filter(i=>i.category===f).length;
  return {ok:true,filter,sort,counts,items:view.map(i=>i.id),total:view.length};
}

export function planQuickSlots(raw){
  const input=snap(raw); if(!input||typeof input!=='object') return {ok:false,reason:'shape'};
  const {items,slots} = input;
  if(!Array.isArray(items)||!Array.isArray(slots)||slots.length!==QUICK_SLOTS) return {ok:false,reason:'slots'};
  const byId=new Map();
  for(const r of items){ const v=validateItem(r); if(!v.ok) return {ok:false,reason:'item'}; if(byId.has(v.item.id)) return {ok:false,reason:'duplicate-id'}; byId.set(v.item.id,v.item); }
  const used=new Set(), out=[];
  for(const s of slots){
    if(s===null){ out.push(null); continue; }
    if(!isId(s)||used.has(s)) return {ok:false,reason:'slot-id'};
    const it=byId.get(s);
    if(!it||it.category!=='consumable') return {ok:false,reason:'not-consumable'};
    used.add(s); out.push({slot:out.length,itemId:s,kind:it.potionKind,count:it.count});
  }
  return {ok:true,slots:out,atomicSave:{fields:['quickSlots','inventory'],note:'퀵슬롯 배치와 인벤토리 원자 저장'}};
}

export function planUseQuickSlot(raw){
  const input=snap(raw); if(!input||typeof input!=='object') return {ok:false,reason:'shape'};
  const {items,slots,slotIndex,eventId,claimedReceiptIds=[]} = input;
  if(!isInt(slotIndex,0,QUICK_SLOTS-1)||!isId(eventId)) return {ok:false,reason:'index-event'};
  if(!Array.isArray(claimedReceiptIds)||claimedReceiptIds.length>1000||claimedReceiptIds.some(x=>typeof x!=='string'||!x)) return {ok:false,reason:'ledger'};
  // 영수증 우선 검사: 마지막 물약 소비 후 아이템이 인벤토리에서 사라지거나 슬롯이 비어도
  // 같은 이벤트 재전송은 empty-slot/검증 실패가 아니라 중복(소비 0)으로 판정한다.
  const prefix=`quickslot:${eventId}:`;
  const own=claimedReceiptIds.filter(x=>x.startsWith(prefix));
  if(own.length){
    const receiptItems=[...new Set(own.map(x=>x.slice(prefix.length)))];
    if(receiptItems.length!==1||!isId(receiptItems[0])) return {ok:false,reason:'event-reuse'};
    const receiptId=prefix+receiptItems[0];
    // 현재 슬롯에 다른 아이템이 명시된 경우에만 이벤트 재사용으로 거부한다.
    const current=Array.isArray(slots)?slots[slotIndex]:undefined;
    if(typeof current==='string'&&current!==receiptItems[0]) return {ok:false,reason:'event-reuse'};
    return {ok:true,duplicate:true,consumed:0,itemId:receiptItems[0],receiptId};
  }
  const plan=planQuickSlots({items,slots}); if(!plan.ok) return plan;
  const slot=plan.slots[slotIndex];
  if(!slot) return {ok:false,reason:'empty-slot'};
  const receiptId=`quickslot:${eventId}:${slot.itemId}`;
  return {ok:true,duplicate:false,consumed:1,kind:slot.kind,itemId:slot.itemId,remaining:slot.count-1,receiptId,
    atomicSave:{fields:['inventory','claimedReceiptIds'],note:'소비와 영수증 원자 저장'}};
}

export function planCompareTooltip(raw){
  const input=snap(raw); if(!input||typeof input!=='object') return {ok:false,reason:'shape'};
  const cand=validateItem(input.candidate), cur=input.equipped===null?null:validateItem(input.equipped);
  if(!cand.ok||(cur&&!cur.ok)) return {ok:false,reason:'item'};
  const c=cand.item, e=cur?cur.item:null;
  if(e&&(!c.slot||c.slot!==e.slot)) return {ok:false,reason:'slot-mismatch'};
  const rows=STATS.map(stat=>{
    const to=c.stats?.[stat]||0, from=e?.stats?.[stat]||0, delta=to-from;
    return {stat,from,to,delta,trend:delta>0?'up':delta<0?'down':'same'};
  }).filter(r=>r.from!==0||r.to!==0);
  const score=rows.reduce((a,r)=>a+r.delta,0);
  return {ok:true,slot:c.slot||null,candidateId:c.id,equippedId:e?e.id:null,rows,
    verdict:!e?'equip-empty':score>0?'upgrade':score<0?'downgrade':'sidegrade',score};
}
