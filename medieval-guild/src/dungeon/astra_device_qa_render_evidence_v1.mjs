// Host must report actual successful draw, never merely query cleanup.
export function createDeviceQaRenderEvidence({maxGapMs=1000}={}){
 if(!Number.isSafeInteger(maxGapMs)||maxGapMs<1)throw Error('maxGapMs');
 let gapMs=0,zeroIntervals=0,breaks=0;
 let generation=null,ticket=null,lastTime=null,lastSuccess=null,intervals=0,durationMs=0,successes=0,failures=0,lost=false,recoveries=0,restored=false;
 const valid=t=>Number.isSafeInteger(t)&&t>=0&&(lastTime===null||t>=lastTime);
 function attach(t){if(!valid(t))return null;lastTime=t;generation=Object.freeze({});ticket=null;lastSuccess=null;intervals=durationMs=successes=failures=recoveries=0;lost=restored=false;gapMs=zeroIntervals=breaks=0;return generation;}
 function begin(g,t){if(generation===null||g!==generation||ticket||!valid(t)||lost&&!restored)return null;lastTime=t;ticket=Object.freeze({});return ticket;}
 function finish(g,k,t,success){if(g!==generation||!ticket||k!==ticket||!valid(t)||typeof success!=='boolean')return false;lastTime=t;ticket=null;if(!success){failures++;lastSuccess=null;return true;}successes++;if(lastSuccess!==null){const dt=t-lastSuccess;if(dt===0)zeroIntervals++;else if(dt>maxGapMs){gapMs+=dt;breaks++;}else{intervals++;durationMs+=dt;}}lastSuccess=t;if(lost&&restored){recoveries++;lost=restored=false;}return true;}
 function lose(g,t){if(!generation||g!==generation||!valid(t)||lost)return false;lastTime=t;ticket=null;lastSuccess=null;lost=true;restored=false;return true;}
 function restore(g,t){if(!generation||g!==generation||!valid(t)||!lost||restored)return false;lastTime=t;restored=true;return true;}
 function interrupt(g,t){if(!generation||g!==generation||!valid(t))return false;lastTime=t;ticket=null;lastSuccess=null;breaks++;return true;}
 function snapshot(){return Object.freeze({successes,failures,intervals,durationMs,gapMs,zeroIntervals,breaks,lost,restored,recoveries,attested:false,status:lost||!intervals||!durationMs||breaks||zeroIntervals?'incomplete':'observed'});}
 return Object.freeze({attach,begin,finish,lose,restore,interrupt,snapshot});
}
