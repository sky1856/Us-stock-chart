// Pure CSM split and light-space texel stabilization planner. No renderer ownership.
export function planShadowCascades({near,far,count=3,lambda=.65,resolution=1024,bounds}){
  if(!Number.isFinite(near)||!Number.isFinite(far)||near<.001||far<=near||far>1e6||!Number.isSafeInteger(count)||count<1||count>4||!Number.isFinite(lambda)||lambda<0||lambda>1||!Number.isSafeInteger(resolution)||resolution<16||resolution>8192||!Array.isArray(bounds)||bounds.length!==count)throw new TypeError('invalid cascade configuration');
  const splits=[near];
  for(let i=1;i<count;i++){
    const u=i/count;
    splits.push(lambda*near*Math.pow(far/near,u)+(1-lambda)*(near+(far-near)*u));
  }
  splits.push(far);
  if(splits.some((v,i)=>i>0&&!(v>splits[i-1])))throw new RangeError('unrepresentable cascade splits');
  const cascades=[];
  for(let i=0;i<count;i++){
    const b=bounds[i];
    if(!b||![b.x,b.y,b.radius].every(v=>Number.isFinite(v)&&Math.abs(v)<=1e6)||b.radius<.001)throw new TypeError('invalid light-space bound');
    // One texel of guard on either side preserves coverage after snapping.
    const half=b.radius*resolution/(resolution-2);
    const texel=2*half/resolution;
    const x=(Math.round(b.x/texel)*texel)||0,y=(Math.round(b.y/texel)*texel)||0;
    cascades.push({near:splits[i],far:splits[i+1],x,y,half,texel,resolution});
  }
  return {splits,cascades};
}
