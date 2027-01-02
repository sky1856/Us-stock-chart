// prop_placement_clearance_v1 — 소품 배치 간격·충돌 순수 검증 계약 (import 0)
// Batch 37/38 등 원화→GLB 변환 뒤 배치·충돌 검증이 별도 단계로 남아 있어 분리.
// 매니페스트(원형 근사)만 검사한다: 겹침·통로/문/스폰/POI 간격·경계·경사·ID 중복.
// 실제 메시 충돌·지형 높이·렌더·실기기는 host(CHOCO) 단계이며 여기서 증명하지 않는다.
// verified/applied=false 고정. digest는 위조 방지 암호가 아니라 변경 식별용 지문이다.
export const MODULE_ID='prop_placement_clearance_v1';
export const MODULE_VERSION='1.0.0';
export const BLOCK_META=Object.freeze({id:MODULE_ID,version:MODULE_VERSION,kind:'pure',deps:Object.freeze([])});

const MAX_PROPS=512, MAX_KEEPOUTS=128, MAX_VIOLATIONS_LISTED=100;
const CLEARANCE_FLOOR=Object.freeze({path:0.35,door:0.5,spawn:0.8,poi:0.5});
const PROP_KINDS=new Set(['solid','decor','trigger']);
const KEEPOUT_KINDS=new Set(['path','door','spawn','poi']);
const TOP_KEYS=new Set(['sceneId','generation','bounds','clearance','props','keepouts']);
const PROP_KEYS=new Set(['id','assetId','kind','x','z','radius','height','slopeDeg','stackable','stackGroup']);
const KEEPOUT_KEYS=new Set(['id','kind','x','z','radius']);
const BOUNDS_KEYS=new Set(['minX','maxX','minZ','maxZ']);
const CLEARANCE_KEYS=new Set(['path','door','spawn','poi','propGap','maxSlopeDeg']);
const EPS=1e-9;

const isPlain=v=>{if(!v||typeof v!=='object'||Array.isArray(v))return false;const p=Object.getPrototypeOf(v);return p===Object.prototype||p===null;};
// 적대적 입력 스냅샷: getter/Proxy/희소배열/비유한수를 호출·수용하지 않고 거부한다.
function snap(v,depth=0){
  if(depth>6)throw 0;
  if(v===null||typeof v==='string'||typeof v==='boolean')return v;
  if(typeof v==='number'){if(!Number.isFinite(v))throw 0;return v;}
  if(Array.isArray(v)){
    if(v.length>1024)throw 0;
    const o=[];
    for(let i=0;i<v.length;i++){const d=Object.getOwnPropertyDescriptor(v,String(i));if(!d||!('value'in d))throw 0;o.push(snap(d.value,depth+1));}
    return o;
  }
  if(isPlain(v)){
    const o={};
    for(const k of Object.keys(v)){
      if(k==='__proto__'||k==='constructor'||k==='prototype')throw 0;
      const d=Object.getOwnPropertyDescriptor(v,k);
      if(!d||!('value'in d))throw 0;
      o[k]=snap(d.value,depth+1);
    }
    return o;
  }
  throw 0;
}
const idOk=v=>typeof v==='string'&&v.length>=1&&v.length<=96&&!/[\u0000-\u001f]/.test(v);
const numOk=(v,lo,hi)=>typeof v==='number'&&Number.isFinite(v)&&v>=lo&&v<=hi;
const keysOk=(o,allowed)=>Object.keys(o).every(k=>allowed.has(k));
const fnv=s=>{let h=0x811c9dc5;for(let i=0;i<s.length;i++){h^=s.charCodeAt(i);h=Math.imul(h,0x01000193)>>>0;}return h.toString(16).padStart(8,'0');};
const dist=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
const reject=reason=>Object.freeze({ok:false,reason,verified:false,applied:false,violations:Object.freeze([])});

export function validatePlacementManifest(rawInput){
  let input;
  try{input=snap(rawInput);}catch{return reject('hostile_or_malformed_input');}
  if(!isPlain(input)||!keysOk(input,TOP_KEYS))return reject('unknown_or_missing_top_field');
  if(!idOk(input.sceneId))return reject('scene_id_invalid');
  if(!Number.isSafeInteger(input.generation)||input.generation<0||input.generation>1e12)return reject('generation_invalid');
  const b=input.bounds;
  if(!isPlain(b)||!keysOk(b,BOUNDS_KEYS)||Object.keys(b).length!==4)return reject('bounds_invalid');
  if(!numOk(b.minX,-10000,10000)||!numOk(b.maxX,-10000,10000)||!numOk(b.minZ,-10000,10000)||!numOk(b.maxZ,-10000,10000))return reject('bounds_invalid');
  if(b.maxX-b.minX<1||b.maxZ-b.minZ<1)return reject('bounds_too_small');

  // 간격 설정: 바닥값 아래로 낮춰 통과시키는 설정을 거부한다. 올리는 것만 허용.
  const c=isPlain(input.clearance)?input.clearance:{};
  if(input.clearance!==undefined&&(!isPlain(input.clearance)||!keysOk(input.clearance,CLEARANCE_KEYS)))return reject('clearance_invalid');
  const clearance={};
  for(const k of Object.keys(CLEARANCE_FLOOR)){
    const v=c[k]===undefined?CLEARANCE_FLOOR[k]:c[k];
    if(!numOk(v,0,10))return reject('clearance_invalid');
    if(v<CLEARANCE_FLOOR[k]-EPS)return reject('clearance_below_floor');
    clearance[k]=v;
  }
  const propGap=c.propGap===undefined?0.02:c.propGap;
  if(!numOk(propGap,0,2))return reject('clearance_invalid');
  const maxSlopeDeg=c.maxSlopeDeg===undefined?30:c.maxSlopeDeg;
  if(!numOk(maxSlopeDeg,1,45))return reject('clearance_invalid');

  if(!Array.isArray(input.props)||input.props.length<1)return reject('empty_props_not_a_pass');
  if(input.props.length>MAX_PROPS)return reject('too_many_props');
  if(!Array.isArray(input.keepouts)||input.keepouts.length<1)return reject('keepouts_unmeasured');
  if(input.keepouts.length>MAX_KEEPOUTS)return reject('too_many_keepouts');

  const violations=[];
  const add=(code,ids)=>violations.push({code,ids:[...ids].sort()});

  const props=[];
  const seenIds=new Set();
  for(const p of input.props){
    if(!isPlain(p)||!keysOk(p,PROP_KEYS)||!idOk(p.id)||!idOk(p.assetId)||!PROP_KINDS.has(p.kind)
      ||!numOk(p.x,-10000,10000)||!numOk(p.z,-10000,10000)||!numOk(p.radius,0.05,8)
      ||(p.height!==undefined&&!numOk(p.height,0,30))
      ||(p.slopeDeg!==undefined&&!numOk(p.slopeDeg,0,90))
      ||(p.stackable!==undefined&&typeof p.stackable!=='boolean')
      ||(p.stackGroup!==undefined&&!idOk(p.stackGroup))){
      return reject('prop_invalid');
    }
    if(seenIds.has(p.id))add('duplicate_id',[p.id]);
    seenIds.add(p.id);
    if(p.stackGroup!==undefined&&p.stackable!==true)add('stack_group_without_stackable',[p.id]);
    if(p.kind==='solid'&&p.slopeDeg===undefined)add('slope_unknown',[p.id]);
    if(p.kind==='solid'&&p.slopeDeg!==undefined&&p.slopeDeg>maxSlopeDeg+EPS)add('slope_too_steep',[p.id]);
    // 경계: 원이 통째로 안에 있어야 한다(trigger는 중심만).
    const r=p.kind==='trigger'?0:p.radius;
    if(p.x-r<b.minX-EPS||p.x+r>b.maxX+EPS||p.z-r<b.minZ-EPS||p.z+r>b.maxZ+EPS)add('out_of_bounds',[p.id]);
    props.push(p);
  }

  const keepouts=[];
  let spawnCount=0;
  for(const k of input.keepouts){
    if(!isPlain(k)||!keysOk(k,KEEPOUT_KEYS)||!idOk(k.id)||!KEEPOUT_KINDS.has(k.kind)
      ||!numOk(k.x,-10000,10000)||!numOk(k.z,-10000,10000)||!numOk(k.radius,0.05,20)){
      return reject('keepout_invalid');
    }
    if(seenIds.has(k.id))add('duplicate_id',[k.id]);
    seenIds.add(k.id);
    if(k.kind==='spawn')spawnCount++;
    if(k.x<b.minX-EPS||k.x>b.maxX+EPS||k.z<b.minZ-EPS||k.z>b.maxZ+EPS)add('keepout_out_of_bounds',[k.id]);
    keepouts.push(k);
  }
  if(spawnCount<1)add('spawn_keepout_missing',[]);

  // 동일 에셋·동일 좌표 중복 배치는 종류와 무관하게 거부(복붙 사고).
  const placementSeen=new Map();
  for(const p of props){
    const key=p.assetId+'@'+p.x+','+p.z;
    if(placementSeen.has(key))add('duplicate_placement',[placementSeen.get(key),p.id]);
    else placementSeen.set(key,p.id);
  }

  const stackExempt=(a,b2)=>a.stackable===true&&b2.stackable===true
    &&a.stackGroup!==undefined&&a.stackGroup===b2.stackGroup;

  for(let i=0;i<props.length;i++){
    for(let j=i+1;j<props.length;j++){
      const a=props[i],b2=props[j];
      const d=dist(a,b2);
      if(a.kind==='solid'&&b2.kind==='solid'){
        if(d<a.radius+b2.radius+propGap-EPS&&!stackExempt(a,b2))add('solid_overlap',[a.id,b2.id]);
      }else if((a.kind==='solid'&&b2.kind==='trigger')||(a.kind==='trigger'&&b2.kind==='solid')){
        const s=a.kind==='solid'?a:b2,t=a.kind==='trigger'?a:b2;
        if(d<s.radius+t.radius-EPS)add('trigger_buried_in_solid',[s.id,t.id]);
      }else if(a.kind==='trigger'&&b2.kind==='trigger'){
        if(d<a.radius+b2.radius-EPS)add('trigger_overlap',[a.id,b2.id]);
      }
      // decor 겹침은 허용(갈대·덩굴 등). 단 duplicate_placement는 위에서 걸린다.
    }
  }

  for(const p of props){
    for(const k of keepouts){
      const d=dist(p,k);
      if(p.kind==='solid'){
        if(d<p.radius+k.radius+clearance[k.kind]-EPS)add('keepout_clearance',[p.id,k.id]);
      }else if(p.kind==='decor'&&(k.kind==='door'||k.kind==='spawn')){
        // 키 큰 장식은 문·스폰을 막는다. 높이 미상이면 막는 쪽으로 본다.
        const tall=p.height===undefined||p.height>=0.4;
        if(tall&&d<p.radius+k.radius+clearance[k.kind]/2-EPS)add('decor_blocks_keepout',[p.id,k.id]);
      }
      // trigger는 POI/통로와 겹치는 것이 정상이라 간격 규칙에서 제외.
    }
  }

  violations.sort((u,v)=>u.code<v.code?-1:u.code>v.code?1:(u.ids.join(',')<v.ids.join(',')?-1:1));
  const canonical=JSON.stringify({s:input.sceneId,g:input.generation,b,clearance,propGap,maxSlopeDeg,
    p:props.map(p=>[p.id,p.assetId,p.kind,p.x,p.z,p.radius,p.height??null,p.slopeDeg??null,p.stackable??null,p.stackGroup??null]),
    k:keepouts.map(k=>[k.id,k.kind,k.x,k.z,k.radius])});
  const listed=violations.slice(0,MAX_VIOLATIONS_LISTED)
    .map(v=>Object.freeze({code:v.code,ids:Object.freeze(v.ids)}));
  return Object.freeze({
    ok:violations.length===0,
    reason:violations.length===0?'placement_clear':'placement_violations',
    verified:false,applied:false,
    sceneId:input.sceneId,generation:input.generation,
    digest:fnv(canonical),
    propCount:props.length,keepoutCount:keepouts.length,
    violationCount:violations.length,
    violations:Object.freeze(listed),
    violationsTruncated:violations.length>listed.length,
  });
}
