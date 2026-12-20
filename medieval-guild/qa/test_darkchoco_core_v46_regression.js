import { probeWebGLSafety, createEngineClock, createResourceTracker } from '../src/dungeon/darkchoco_core_v46.js';
const failed = (() => {
const failed=[];
const check=(name,ok)=>{if(!ok) failed.push(name);};
const f=0x8d40,d=0x8ca9,db=0x8ca6,p=0x88ec,pb=0x88ef,tb=0x8069, complete=0x8cd5;
function mock(lost=false, throwUpload=false, hasPbo=false) {
  const st={read:{read:1},draw:{draw:1},tex:{tex:1},unpack:hasPbo?{pbo:1}:null,alloc:0};
  const gl={
    isContextLost:()=>lost,
    getParameter(k){if(k===0x1f02)return 'WebGL 2.0'; if(k===db)return st.draw;if(k===pb)return st.unpack;if(k===tb)return st.tex;return null;},
    getExtension:()=>({}),
    createTexture(){st.alloc++;return {};},bindTexture(k,v){st.tex=v;},
    texImage2D(){if(st.unpack||throwUpload)throw Error('texture upload');},
    createFramebuffer:()=>({}), bindFramebuffer(k,v){if(k===f)st.read=st.draw=v;else if(k===d)st.draw=v;},
    framebufferTexture2D(){},checkFramebufferStatus:()=>complete,
    bindBuffer(k,v){if(k===p)st.unpack=v;},
    deleteFramebuffer(){},deleteTexture(){}
  };return {st,gl};
}
const x=mock();const before={...x.st};const rx=probeWebGLSafety(x.gl);
check('probe preserves independent read/draw/texture bindings',rx.bloomAllowed===true&&x.st.read===before.read&&x.st.draw===before.draw&&x.st.tex===before.tex);
const y=mock(false,false,true);const up=y.st.unpack;const ry=probeWebGLSafety(y.gl);
check('probe succeeds and restores pixel unpack buffer',ry.bloomAllowed===true&&y.st.unpack===up);
const z=mock(false,true,true);const bz={...z.st};const rz=probeWebGLSafety(z.gl);
check('exception restores read/draw/texture/PBO',rz.bloomAllowed===false&&z.st.read===bz.read&&z.st.draw===bz.draw&&z.st.tex===bz.tex&&z.st.unpack===bz.unpack);
const w=mock(true);const rw=probeWebGLSafety(w.gl);
check('already-lost GL blocked before allocation',!rw.canRender()&&w.st.alloc===0);
const c=createEngineClock();c.step(0);let thrown=false;
try{c.step(20,()=>{throw null;});}catch(e){thrown=e===null;}
check('fixed step propagates null exception after accounting',thrown&&c.stats.callbackErrors===1&&c.battleTime===0.02);
const rt=createResourceTracker();
let good=0;
rt.track({get dispose(){throw Error('accessor failure');}},'texture');
rt.track({dispose(){good++;}},'geometry');
let result;
try{result=rt.disposeOwned();}catch{}
check('throwing dispose accessor does not stop other resource cleanup',good===1&&result?.errors===1&&result?.disposed===1);
return failed;
})();
if (failed.length) throw Error(failed.join('\n'));
console.log('CORE/RENDER/MEMORY regressions: 6/6');
