import {createObjectPool} from '../src/dungeon/darkchoco_core_v46.js';
function poolQA(make){
 let passed=0,failed=[];const check=(n,v)=>v?passed++:failed.push(n);
 let a={},threw=false;try{make(()=>a,null,2,2)}catch(e){threw=e instanceof TypeError}check("duplicate prealloc rejects",threw);
 a={};let p=make(()=>a,null,0,2);const first=p.acquire();check("duplicate growth returns null",p.acquire()===null);check("growth counters intact",p.stats().created===1&&p.stats().inUse===1&&p.stats().factoryErrors===1);check("first releases",p.release(first)&&p.stats().inUse===0);check("reacquire existing",p.acquire()===first);
 a={};p=make(()=>a,null,1,1);const held=p.acquire();threw=false;try{make(()=>a,null,1,1)}catch(e){threw=e instanceof TypeError}check("cross pool rejects",threw);check("first owner intact",p.release(held)&&p.stats().free===1);
 const b=make(()=>({}),null,3,3),x=b.acquire(),y=b.acquire(),z=b.acquire();check("unique objects",x!==y&&y!==z&&z!==x);check("release all",b.releaseAll()===3&&b.stats().inUse===0&&b.stats().free===3);
 return {passed,failed,total:passed+failed.length};
}
const result=poolQA(createObjectPool);console.log(JSON.stringify(result));if(result.failed.length)process.exitCode=1;
