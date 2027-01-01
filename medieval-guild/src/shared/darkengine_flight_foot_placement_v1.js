// Local east/up/south metres; host supplies terrain height and applies IK.
export function queryFootPlacement({target,hip,heightAt,reach,probe=.25,maxSlope=35}={}){
 const valid=v=>Array.isArray(v)&&v.length===3&&Array.from(v).every(Number.isFinite);
 if(!valid(target)||!valid(hip)||typeof heightAt!=='function'||!Number.isFinite(reach)||reach<=0||!Number.isFinite(probe)||probe<=0||!Number.isFinite(maxSlope)||maxSlope<0||maxSlope>=90)throw new RangeError('foot placement');
 const [x,,z]=target;
 const h=heightAt(x,z),a=heightAt(x-probe,z),b=heightAt(x+probe,z),c=heightAt(x,z-probe),d=heightAt(x,z+probe);
 if(![h,a,b,c,d].every(Number.isFinite))return Object.freeze({status:'unresolved'});
 const dx=(b-a)/(2*probe),dz=(d-c)/(2*probe),length=Math.hypot(dx,1,dz);
 if(!Number.isFinite(length))return Object.freeze({status:'unresolved'});
 const slope=Math.atan(Math.hypot(dx,dz))*180/Math.PI,point=[x,h,z],distance=Math.hypot(...point.map((v,i)=>v-hip[i]));
 return Object.freeze({status:slope>maxSlope?'steep':distance>reach?'unreachable':'valid',point:Object.freeze(point),normal:Object.freeze([-dx/length,1/length,-dz/length]),slope,distance});
}
