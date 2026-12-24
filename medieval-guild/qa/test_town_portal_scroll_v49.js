
import assert from 'node:assert/strict';
import {createPortalState,validatePortalState,planUseScroll,planCompleteChannel,planReturnPortal,PORTAL_CONFIG} from '../src/rpg/town_portal_scroll_v49.js';
let n=0;const t=(name,fn)=>{fn();n++;console.log('ok',name);};
const pos={zone:'catacombs',x:12,y:-3,z:40};
t('initial',()=>assert.equal(validatePortalState(createPortalState()).ok,true));
t('use',()=>{const r=planUseScroll({state:createPortalState(),eventId:'e1',nowMs:1000,scrolls:2,position:pos,inCombat:false});assert.equal(r.ok,true);assert.equal(r.scrolls,1);assert.equal(r.channelMs,3000);});
t('duplicate no consume',()=>{const a=planUseScroll({state:createPortalState(),eventId:'e1',nowMs:0,scrolls:2,position:pos,inCombat:false});const b=planUseScroll({state:a.nextState,eventId:'e1',nowMs:0,scrolls:1,position:pos,inCombat:false});assert.equal(b.duplicate,true);assert.equal(b.scrolls,1);});
t('combat blocked',()=>assert.equal(planUseScroll({state:createPortalState(),eventId:'e2',nowMs:0,scrolls:1,position:pos,inCombat:true}).reason,'in-combat'));
t('no scroll',()=>assert.equal(planUseScroll({state:createPortalState(),eventId:'e2',nowMs:0,scrolls:0,position:pos,inCombat:false}).reason,'no-scroll'));
t('town zone blocked',()=>assert.equal(planUseScroll({state:createPortalState(),eventId:'e2',nowMs:0,scrolls:1,position:{...pos,zone:'arden_town'},inCombat:false}).ok,false));
t('complete and return restores point',()=>{const a=planUseScroll({state:createPortalState(),eventId:'e3',nowMs:0,scrolls:1,position:pos,inCombat:false});const b=planCompleteChannel({state:a.nextState});assert.equal(b.destination.zone,'arden_town');const c=planReturnPortal({state:b.nextState,nowMs:5000});assert.deepEqual({...c.destination},pos);assert.equal(c.nextState.cooldownUntilMs,35000);});
t('cooldown',()=>{const s={phase:'idle',returnPoint:null,cooldownUntilMs:9000,processedEventIds:[]};const r=planUseScroll({state:s,eventId:'e4',nowMs:1000,scrolls:1,position:pos,inCombat:false});assert.equal(r.retryAfterMs,8000);});
t('forged phase',()=>assert.equal(validatePortalState({phase:'flying',returnPoint:null,cooldownUntilMs:0,processedEventIds:[]}).ok,false));
t('getter not run',()=>{let c=0;const o={};Object.defineProperty(o,'state',{enumerable:true,get(){c++;throw new Error('x');}});assert.equal(planUseScroll(o).ok,false);assert.equal(c,0);});
t('sparse processed',()=>{const s={phase:'idle',returnPoint:null,cooldownUntilMs:0,processedEventIds:new Array(2)};assert.equal(validatePortalState(s).ok,false);});
t('huge coord',()=>assert.equal(planUseScroll({state:createPortalState(),eventId:'e5',nowMs:0,scrolls:1,position:{...pos,x:1e250},inCombat:false}).ok,false));
t('config',()=>assert.equal(PORTAL_CONFIG.channelMs,3000));
console.log(`PASS ${n}`);
