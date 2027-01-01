
import test from "node:test";import assert from "node:assert";
import{createRitual,RITUALS}from "../arka-ritual-sequence-v1.js";
import{createResonance}from "../arka-resonance-sync-v1.js";
test("15 rituals",()=>assert.equal(RITUALS.length,15));
test("names",()=>assert.equal(RITUALS[0].name,"황혼의 서곡"));
test("flow",()=>{let r=createRitual();assert.equal(r.start("ritual-1",{}).ok,true);let s=r.advance(30);assert.equal(s.state,"active");s=r.advance(40);assert.equal(s.state,"recovery");s=r.advance(50);assert.equal(s.state,"idle")});
test("cooldown",()=>{let r=createRitual();r.start("ritual-1",{});r.advance(120);assert.equal(r.start("ritual-1",{}).reason,"cooldown")});
test("energy",()=>{let r=createRitual();r.start("ritual-3",{});r.advance(200);assert.ok(r.snapshot().energy<=100)});
test("hostile",()=>assert.throws(()=>createRitual().start("ritual-1",{get x(){return 1}})));
test("resonance awaken",()=>{let r=createResonance(80);assert.equal(r.apply({delta:10}).awakened,true)});
test("unlock",()=>assert.ok(createResonance(90).snapshot().unlocked.includes("ritual-tier3")));
test("rest",()=>assert.ok(createResonance(10).rest(10).rate>10));
test("clamp",()=>assert.equal(createResonance(99).apply({delta:99}).rate,100));
