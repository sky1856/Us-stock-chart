import assert from 'node:assert/strict';
import {isAsyncResult,describeSyncError} from '../src/dungeon/astra_sync_boundary_v1.mjs';
let checks=0;
const eq=(a,b)=>{assert.equal(a,b);checks++;};
const tick=()=>new Promise(r=>setImmediate(r));
for(const v of [null,undefined,0,false,true,'',Symbol('x'),1n,{},[],()=>{},Object.create(null),{then:1}])eq(isAsyncResult(v),false);
let calls=0;const self={then(resolve){calls++;resolve(calls<1000?self:0)}};
eq(isAsyncResult(self),true);eq(isAsyncResult({async then(){calls++;throw Error('not called')}}),true);
eq(isAsyncResult({get then(){calls++;throw Error('getter')}}),true);
const inherited=Object.create({then(){calls++}});eq(isAsyncResult(inherited),true);
Object.defineProperty(inherited,'then',{value:0});eq(isAsyncResult(inherited),false);
const native=Promise.reject(Error('native'));native.then=()=>{calls++;throw Error('override')};eq(isAsyncResult(native),true);
eq(isAsyncResult(Promise.reject(Error('plain'))),true);
eq(isAsyncResult(Promise.resolve(1)),true);
let ctorReads=0;const unusual=Promise.resolve(1);Object.defineProperty(unusual,'constructor',{get(){ctorReads++;throw Error('ctor')}});
eq(isAsyncResult(unusual),true);eq(ctorReads,0);
let speciesReads=0;class Sub extends Promise{static get [Symbol.species](){speciesReads++;return Promise;}}
eq(isAsyncResult(Sub.resolve(1)),true);eq(speciesReads,0);
const payload={};const fulfilled=Promise.resolve(payload);payload.then=()=>{calls++};eq(isAsyncResult(fulfilled),true);
let deep=null;for(let i=0;i<33;i++)deep=Object.create(deep);eq(isAsyncResult(deep),true);
await tick();eq(calls,0);
for(const fallback of ['unprintable disposal error','unprintable lifecycle error','unprintable scheduler error']){
 eq(describeSyncError({get message(){throw Error('bad')}},fallback),fallback);
 eq(describeSyncError({message:{toString(){throw Error('bad')}}},fallback),fallback);
 eq(describeSyncError(Error('normal'),fallback),'normal');
 eq(describeSyncError(Error('x'.repeat(400)),fallback),'x'.repeat(240));
 eq(describeSyncError(null,fallback),'null');
 eq(describeSyncError(Error(''),fallback),'');
 eq(describeSyncError(Error(''),fallback,'scheduler error'),'scheduler error');
}
for(const f of ['',null,5,'x'.repeat(241)]){assert.throws(()=>describeSyncError(Error('x'),f));checks++;}
for(const f of ['',5,'x'.repeat(241)]){assert.throws(()=>describeSyncError(Error('x'),'fallback',f));checks++;}
console.log('ASTRA shared sync boundary QA '+checks+' PASS');
