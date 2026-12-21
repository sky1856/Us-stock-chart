
import assert from 'node:assert/strict';
import {planEquipSync,planUnequipSync,SYNC_TARGETS} from '../src/rpg/bag_field_3d_equip_sync_v49.js';
let n=0;const t=(name,fn)=>{fn();n++;};
const base={eventId:'e1',classId:'warrior',slot:'weapon',itemId:'sword_1',itemSlot:'weapon',appearanceVersion:3,processedEventIds:[],equipped:{weapon:null,armor:'armor_1'}};
t('equip sync all targets',()=>{const r=planEquipSync(base);assert.equal(r.ok,true);assert.deepEqual([...r.syncTargets],['bag3d','town3d','field3d']);assert.equal(r.appearanceVersion,4);});
t('duplicate no version bump',()=>{const r=planEquipSync({...base,processedEventIds:['e1']});assert.equal(r.duplicate,true);assert.equal(r.appearanceVersion,3);});
t('slot mismatch',()=>assert.equal(planEquipSync({...base,itemSlot:'helm'}).ok,false));
t('archer rejected',()=>assert.equal(planEquipSync({...base,classId:'archer'}).ok,false));
t('paladin rejected',()=>assert.equal(planEquipSync({...base,classId:'paladin'}).ok,false));
t('cape cosmetic only',()=>{const r=planEquipSync({...base,slot:'cape',itemId:'cape_1',itemSlot:'cape'});assert.equal(r.cosmeticOnly,true);assert.equal(r.savedSlot,false);assert.equal(r.nextEquipped.cape,undefined);});
t('unequip',()=>{const r=planUnequipSync({eventId:'e2',slot:'armor',appearanceVersion:4,processedEventIds:[],equipped:{armor:'armor_1'}});assert.equal(r.nextEquipped.armor,null);});
t('unknown equipped slot',()=>assert.equal(planEquipSync({...base,equipped:{cape:'cape_1'}}).ok,false));
t('getter',()=>{let c=0;const o={};Object.defineProperty(o,'eventId',{enumerable:true,get(){c++;throw 0;}});assert.equal(planEquipSync(o).ok,false);assert.equal(c,0);});
t('sparse processed',()=>assert.equal(planEquipSync({...base,processedEventIds:new Array(1)}).ok,false));
t('targets frozen count',()=>assert.equal(SYNC_TARGETS.length,3));
console.log(`PASS ${n}`);
