
import assert from 'node:assert/strict';
import {OOO_MODULES,validateOooManifest,planOooContract,planOooGate} from '../src/rpg/ooo_master_contract_v49.js';
let n=0;const t=(name,fn)=>{fn();n++;};
const manifest=OOO_MODULES.map(x=>({...x}));
t('manifest',()=>assert.equal(validateOooManifest().ok,true));
t('nine modules',()=>assert.equal(OOO_MODULES.length,9));
t('contract ok',()=>assert.equal(planOooContract({manifest,saveChars:100000,ledgerCount:1000,receipts:['ambush_reward:r1','gate_unlock:abyss_gate']}).ok,true));
t('save over rejected',()=>assert.equal(planOooContract({manifest,saveChars:100001,ledgerCount:0,receipts:[]}).reason,'save-capacity'));
t('ledger over rejected',()=>assert.equal(planOooContract({manifest,saveChars:0,ledgerCount:1001,receipts:[]}).ok,false));
t('duplicate receipt rejected',()=>assert.equal(planOooContract({manifest,saveChars:0,ledgerCount:2,receipts:['ambush_reward:r1','ambush_reward:r1']}).ok,false));
t('tampered file rejected',()=>{const m=manifest.map(x=>({...x}));m[0].file='x.js';assert.equal(validateOooManifest(m).ok,false);});
t('gate module only',()=>{const r=planOooGate({moduleQaPassed:true,integrationVerified:false,deviceVerified:false});assert.equal(r.moduleReady,true);assert.equal(r.releaseReady,false);});
t('gate all ready',()=>assert.equal(planOooGate({moduleQaPassed:true,integrationVerified:true,deviceVerified:true}).releaseReady,true));
t('getter',()=>{let c=0;const o={};Object.defineProperty(o,'manifest',{enumerable:true,get(){c++;throw 0;}});assert.equal(planOooContract(o).ok,false);assert.equal(c,0);});
t('sparse manifest',()=>assert.equal(validateOooManifest(new Array(9)).ok,false));
console.log(`PASS ${n}`);
