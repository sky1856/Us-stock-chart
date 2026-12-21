import assert from 'node:assert/strict';
import {planBagView,planQuickSlots,planUseQuickSlot,planCompareTooltip,validateItem} from '../src/rpg/act1_bag_quickslot_v48.js';
let pass=0; const t=(name,fn)=>{fn();pass++;};
const items=[
 {id:'sword_1',name:'잿빛 검',category:'weapon',grade:'rare',level:10,count:1,slot:'weapon_r',stats:{atk:50,crit:5},acquiredAt:3},
 {id:'sword_2',name:'심연의 검',category:'weapon',grade:'legendary',level:16,count:1,slot:'weapon_r',stats:{atk:90,crit:3},acquiredAt:9},
 {id:'potion_hp',name:'체력 물약',category:'consumable',grade:'common',level:1,count:5,potionKind:'hp'},
 {id:'potion_mp',name:'마나 물약',category:'consumable',grade:'common',level:1,count:2,potionKind:'mp'},
 {id:'herb_1',name:'약초',category:'material',grade:'common',level:1,count:20},
];
t('filter+sort',()=>{const r=planBagView({items,filter:'weapon',sort:'grade'});assert.equal(r.ok,true);assert.deepEqual(r.items,['sword_2','sword_1']);assert.equal(r.counts.all,5);});
t('search',()=>{assert.deepEqual(planBagView({items,search:'물약'}).items.sort(),['potion_hp','potion_mp']);});
t('bad filter',()=>assert.equal(planBagView({items,filter:'constructor'}).ok,false));
t('duplicate id',()=>assert.equal(planBagView({items:[items[0],items[0]]}).ok,false));
t('sparse',()=>{const a=[items[0]];a.length=2;assert.equal(planBagView({items:a}).ok,false);});
t('getter not run',()=>{let n=0;const o={...items[0]};Object.defineProperty(o,'name',{get(){n++;throw new Error('x');}});assert.equal(validateItem(o).ok,false);assert.equal(n,0);});
t('huge stat',()=>assert.equal(validateItem({...items[0],stats:{atk:1e250}}).ok,false));
t('numeric name',()=>assert.equal(validateItem({...items[0],name:'123'}).ok,false));
t('quickslots ok',()=>{const r=planQuickSlots({items,slots:['potion_hp','potion_mp',null,null]});assert.equal(r.ok,true);assert.equal(r.slots[0].kind,'hp');});
t('quickslot non-consumable',()=>assert.equal(planQuickSlots({items,slots:['sword_1',null,null,null]}).ok,false));
t('quickslot dup',()=>assert.equal(planQuickSlots({items,slots:['potion_hp','potion_hp',null,null]}).ok,false));
t('use once',()=>{const r=planUseQuickSlot({items,slots:['potion_hp',null,null,null],slotIndex:0,eventId:'ev_1'});assert.equal(r.consumed,1);assert.equal(r.remaining,4);});
t('use duplicate',()=>{const r=planUseQuickSlot({items,slots:['potion_hp',null,null,null],slotIndex:0,eventId:'ev_1',claimedReceiptIds:['quickslot:ev_1:potion_hp']});assert.equal(r.duplicate,true);assert.equal(r.consumed,0);});
t('event reuse other item',()=>assert.equal(planUseQuickSlot({items,slots:['potion_mp',null,null,null],slotIndex:0,eventId:'ev_1',claimedReceiptIds:['quickslot:ev_1:potion_hp']}).ok,false));
t('empty slot',()=>assert.equal(planUseQuickSlot({items,slots:[null,null,null,null],slotIndex:0,eventId:'ev_2'}).ok,false));
t('receipt first empty slot',()=>{const r=planUseQuickSlot({items:[],slots:[null,null,null,null],slotIndex:0,eventId:'ev_1',claimedReceiptIds:['quickslot:ev_1:potion_hp']});assert.equal(r.ok,true);assert.equal(r.duplicate,true);assert.equal(r.consumed,0);assert.equal(r.itemId,'potion_hp');});
t('receipt first item removed',()=>{const r=planUseQuickSlot({items:items.filter(i=>i.id!=='potion_hp'),slots:['potion_hp',null,null,null],slotIndex:0,eventId:'ev_1',claimedReceiptIds:['quickslot:ev_1:potion_hp']});assert.equal(r.duplicate,true);assert.equal(r.consumed,0);});
t('receipt first count zero',()=>{const r=planUseQuickSlot({items:[{...items[2],count:0}],slots:['potion_hp',null,null,null],slotIndex:0,eventId:'ev_1',claimedReceiptIds:['quickslot:ev_1:potion_hp']});assert.equal(r.duplicate,true);assert.equal(r.consumed,0);});
t('receipt first malformed own',()=>assert.equal(planUseQuickSlot({items,slots:[null,null,null,null],slotIndex:0,eventId:'ev_1',claimedReceiptIds:['quickslot:ev_1:']}).ok,false));
t('receipt first conflicting own',()=>assert.equal(planUseQuickSlot({items,slots:[null,null,null,null],slotIndex:0,eventId:'ev_1',claimedReceiptIds:['quickslot:ev_1:potion_hp','quickslot:ev_1:potion_mp']}).ok,false));
t('foreign receipt ignored',()=>{const r=planUseQuickSlot({items,slots:['potion_hp',null,null,null],slotIndex:0,eventId:'ev_9',claimedReceiptIds:['story:ev_9:potion_hp','quickslot:ev_8:potion_hp']});assert.equal(r.ok,true);assert.equal(r.consumed,1);});
t('compare upgrade',()=>{const r=planCompareTooltip({candidate:items[1],equipped:items[0]});assert.equal(r.verdict,'upgrade');assert.equal(r.rows.find(x=>x.stat==='atk').delta,40);assert.equal(r.rows.find(x=>x.stat==='crit').trend,'down');});
t('compare empty',()=>assert.equal(planCompareTooltip({candidate:items[0],equipped:null}).verdict,'equip-empty'));
t('compare slot mismatch',()=>assert.equal(planCompareTooltip({candidate:items[1],equipped:{...items[0],slot:'chest'}}).ok,false));
console.log(`EEE3 QA ${pass} pass, 0 fail`);
