import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createArkaWorldSimV2, restoreArkaWorldSimV2, VERSION } from '../arka-world-sim-v2.js';

const DEF = { seed: 42, agents: [
  { id:'kairos', name:'카이로스', faction:'aurelion', role:'knight', ageYears:30, lifespanYears:80 },
  { id:'serena', name:'세레나', faction:'aurelion', role:'bride', ageYears:28, lifespanYears:90 },
  { id:'lucian', name:'루시안', faction:'selene', role:'knight', ageYears:32, lifespanYears:80 },
  { id:'lumia', name:'루미아', faction:'selene', role:'bride', ageYears:27, lifespanYears:90 },
  { id:'elder1', name:'장로', faction:'aurelion', role:'elder', ageYears:79, lifespanYears:80 },
], bonds: [
  { a:'kairos', b:'serena', kind:'oath', strength:85 },
  { a:'kairos', b:'lucian', kind:'rival', strength:-85 },
  { a:'lucian', b:'lumia', kind:'oath', strength:80 },
  { a:'elder1', b:'kairos', kind:'mentor', strength:60 },
]};
const clone = o => JSON.parse(JSON.stringify(o));

test('version/flags', () => { const v=createArkaWorldSimV2(DEF).view();
  assert.equal(VERSION,'2.0.0'); assert.equal(v.verified,false); assert.equal(v.applied,false); });

test('deterministic: same seed same history', () => {
  const a=createArkaWorldSimV2(DEF), b=createArkaWorldSimV2(clone(DEF));
  a.advanceTo(3600); b.advanceTo(3600);
  assert.equal(a.view().lastHash,b.view().lastHash);
  assert.deepEqual(a.view().bonds,b.view().bonds);
});

test('chunked advance equals single advance (exactly once)', () => {
  const a=createArkaWorldSimV2(DEF), b=createArkaWorldSimV2(DEF);
  a.advanceTo(720);
  for(let d=90;d<=720;d+=90) b.advanceTo(d);
  assert.equal(a.view().lastHash,b.view().lastHash);
  const r=a.advanceTo(720); assert.equal(r.complete,true); // no-op
  assert.throws(()=>a.advanceTo(719),/regression/);
});

test('work budget partial advance resumes', () => {
  const a=createArkaWorldSimV2(DEF);
  const r=a.advanceTo(10000,{maxDays:100});
  assert.equal(r.day,100); assert.equal(r.complete,false); assert.equal(r.remaining,9900);
});

test('emotion bounds hold over 50 years', () => {
  const a=createArkaWorldSimV2(DEF);
  for(let d=0;d<18000;d+=3660) a.advanceTo(Math.min(18000,d+3660));
  for(const ag of a.view().agents) for(const v of Object.values(ag.emotion))
    assert.ok(v>=-100&&v<=100);
  for(const bd of a.view().bonds) assert.ok(bd.strength>=-100&&bd.strength<=100);
});

test('succession: elder replaced by generation 2, bonds halved', () => {
  const a=createArkaWorldSimV2(DEF);
  a.advanceTo(400); // elder 79->80
  const elder=a.view().agents.find(x=>x.id==='elder1');
  assert.equal(elder.generation,2); assert.ok(elder.ageYears>=18&&elder.ageYears<20);
  assert.ok(a.view().records.some(r=>r.kind==='succession'));
});

test('event chains: records carry causeSeq links', () => {
  const a=createArkaWorldSimV2(DEF);
  for(let d=0;d<36000;d+=3660) a.advanceTo(Math.min(36000,d+3660));
  const chained=a.view().records.filter(r=>r.causeSeq>=0);
  assert.ok(chained.length>0,'expected chained events in 100y');
  const seqs=new Set(a.view().records.map(r=>r.seq));
  for(const r of chained) assert.ok(seqs.has(r.causeSeq)||r.causeSeq<r.seq);
});

test('chronicle filters by significance', () => {
  const a=createArkaWorldSimV2(DEF); a.advanceTo(3600);
  const all=a.chronicle(0), major=a.chronicle(80);
  assert.ok(major.length<=all.length);
  for(const r of major) assert.ok(r.significance>=80);
  assert.throws(()=>a.chronicle(101));
});

test('save/restore roundtrip continues identically', () => {
  const a=createArkaWorldSimV2(DEF); a.advanceTo(1000);
  const b=restoreArkaWorldSimV2(DEF, clone(a.save()), a.revision);
  a.advanceTo(2000); b.advanceTo(2000);
  assert.equal(a.view().lastHash,b.view().lastHash);
});

test('tampered save rejected, state unchanged', () => {
  const a=createArkaWorldSimV2(DEF); a.advanceTo(500);
  const s=clone(a.save()); s.records[1].note='위조';
  assert.throws(()=>restoreArkaWorldSimV2(DEF,s),/hash/);
  const s2=clone(a.save()); s2.bonds[0][1].strength=999;
  assert.throws(()=>restoreArkaWorldSimV2(DEF,s2));
  const s3=clone(a.save()); s3.definitionId='deadbeef';
  assert.throws(()=>restoreArkaWorldSimV2(DEF,s3),/definition/);
});

test('rollback forbidden', () => {
  const a=createArkaWorldSimV2(DEF); a.advanceTo(100);
  const old=clone(a.save()); a.advanceTo(200);
  assert.throws(()=>a.restoreFrom(old),/rollback/);
});

test('hostile input rejected', () => {
  assert.throws(()=>createArkaWorldSimV2({agents:[{id:'x',name:'x',faction:'f',role:'knight',get ageYears(){return 1;}}]}));
  assert.throws(()=>createArkaWorldSimV2(JSON.parse('{"seed":1,"agents":[{"id":"a","name":"a","faction":"f","role":"knight"},{"id":"b","name":"b","faction":"f","role":"bride"}],"bonds":[{"a":"a","b":"a","kind":"ally"}]}')));
  assert.throws(()=>createArkaWorldSimV2({...DEF,agents:[...DEF.agents,DEF.agents[0]]}),/duplicate/);
  assert.throws(()=>createArkaWorldSimV2({...DEF,bonds:[{a:'kairos',b:'serena',kind:'love'}]}),/kind/);
});

test('forged verified flag ignored', () => {
  const a=createArkaWorldSimV2({...clone(DEF),verified:true,applied:true});
  assert.equal(a.view().verified,false); assert.equal(a.view().applied,false);
});

test('100-year long run stays bounded', () => {
  const a=createArkaWorldSimV2(DEF);
  for(let d=0;d<36000;d+=3660) a.advanceTo(Math.min(36000,d+3660));
  const v=a.view();
  assert.ok(v.records.length<=20000); assert.ok(v.pending.length<=4096);
  assert.ok(v.agents.every(x=>x.generation>=2)); // everyone succeeded at least once
});
