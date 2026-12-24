// Extract the actual production functions; CPU-only contract regression, no WebGL.
import {readFileSync} from 'node:fs';
const adapter=readFileSync(new URL('../src/dungeon/darkchoco_astra_mobile_opt_v93.mjs',import.meta.url),'utf8');
const host=readFileSync(new URL('../src/dungeon3d.js',import.meta.url),'utf8');
function run(adapter,host){
const grab = (s, re) => { const m=s.match(re); if(!m) throw Error("source pattern missing: "+re); return m[0]; };
const makeAdapter = new Function("H", grab(adapter,/const isFiniteNum = [^\n]+/) + "\n" + grab(adapter,/const clamp = [^\n]+/) + "\n" + grab(adapter,/const call = \(name, fallback\) => \{[\s\S]*?\n  \};/) + "\n" + grab(adapter,/function readCap\(\) \{[\s\S]*?\n  \}/) + ";return readCap;");
const makeHost = new Function("V49","return ({"+grab(host,/getCap: \(\) => \{[\s\S]*?\n      \},/)+"}).getCap;");
let count=0;
function eq(name, actual, expected) { if(!Object.is(actual,expected)) throw Error(name+": "+actual+" !== "+expected); count++; }
for(const [v,want] of [[undefined,0],[null,0],[NaN,0],["45",0],[Infinity,0],[-Infinity,0],[-1,0],[101,0],[0,0],[45,45],[100,100],[44.6,45]]) eq("adapter "+String(v),makeAdapter({getCap:()=>v})(),want);
eq("adapter missing",makeAdapter({})(),0);
eq("adapter throw",makeAdapter({getCap(){throw Error("x")}})(),0);
for(const [state,want] of [[null,0],[undefined,0],[{everValid:false,effectiveCap:100},0],[{effectiveCap:100},0],[{everValid:true,effectiveCap:45},45],[{everValid:true,effectiveCap:0},0],[{everValid:true,effectiveCap:100},100],[{everValid:true,effectiveCap:NaN},0],[{everValid:true,effectiveCap:101},0],[{everValid:true,effectiveCap:"45"},0],[{everValid:true,fallback:true,effectiveCap:45},45]]) eq("host "+JSON.stringify(state),makeHost({bridge:{capState:()=>state}})(),want);
eq("host missing",makeHost({})(),0);
eq("host throw",makeHost({bridge:{capState(){throw Error("x")}}})(),0);
let state={everValid:true,effectiveCap:100};
const combined=makeAdapter({getCap:makeHost({bridge:{capState:()=>state}})});
eq("combined valid",combined(),100);
state={everValid:false,effectiveCap:100};eq("combined invalid",combined(),0);
state={everValid:true,effectiveCap:45,fallback:true};eq("combined hold",combined(),45);
state={everValid:true,effectiveCap:0};eq("combined zero",combined(),0);
return count;
}
console.log('ASTRA v93 cap fail-closed: '+run(adapter,host)+' PASS');
