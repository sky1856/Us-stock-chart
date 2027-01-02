// 아르카 성단 세계 시뮬 고급화 — 다크뮤즈엔진 순수 로직 모듈 v2.0.1
// 관계 그래프 · 다차원 감정 · 세대교체 · 사건 연쇄 · 관찰자 연대기.
// v1(생활/시대/외교)과 영역 분리: 이 모듈은 인물 관계와 그 귀결만 담당한다.
// 결정적 시드 RNG, 호스트/렌더/네트워크 없음. verified/applied=false.
export const VERSION = '2.0.1';
export const VERIFIED = false;
export const APPLIED = false;

const MAX_DAY = 365000, MAX_AGENTS = 512, MAX_BONDS = 8192;
const MAX_RECORDS = 20000, MAX_PENDING = 4096, MAX_ADVANCE = 3660;
const DAYS_PER_YEAR = 360;
const ID_RE = /^[a-zA-Z0-9][a-zA-Z0-9_.:-]{0,95}$/;
const ROLES = new Set(['knight','bride','subordinate','elder','artisan','archivist']);
const BOND_KINDS = new Set(['ally','rival','mentor','family','oath']);
const EVENT_KINDS = new Set(['festival','duel','oath','betrayal','rescue','discovery','mourning']);
const die = m => { throw new RangeError('ArkaWorldSimV2: ' + m); };
const isInt = (v,lo,hi) => Number.isSafeInteger(v) && v >= lo && v <= hi;
const int = (v,lo,hi,m) => isInt(v,lo,hi) ? v : die(m);
const id = (v,m='id') => typeof v==='string' && ID_RE.test(v) ? v : die(m);
const label = (v,m='label') => typeof v==='string' && v.length>0 && v.length<=120 ? v : die(m);
const cmp = (a,b) => a<b?-1:a>b?1:0;
const clamp = (v,lo,hi) => Math.max(lo, Math.min(hi, v));

function snapshotPlain(value, depth=0){
  if(depth>12) die('input too deep');
  if(value===null||typeof value==='number'||typeof value==='boolean'||typeof value==='string'){
    if(typeof value==='number'&&!Number.isFinite(value)) die('non-finite');
    return value;
  }
  if(typeof value!=='object') die('non-plain input');
  let proto; try{proto=Object.getPrototypeOf(value);}catch{die('hostile input');}
  if(Array.isArray(value)){
    if(value.length>8192) die('array too large');
    const out=[];
    for(let i=0;i<value.length;i++){
      const d=Object.getOwnPropertyDescriptor(value,i);
      if(!d||!('value' in d)) die('hostile element');
      out.push(snapshotPlain(d.value,depth+1));
    } return out;
  }
  if(proto!==Object.prototype&&proto!==null) die('non-plain object');
  let keys; try{keys=Object.keys(value);}catch{die('hostile input');}
  if(keys.length>256) die('object too large');
  const out={};
  for(const k of keys){
    if(k==='__proto__'||k==='constructor'||k==='prototype') die('forbidden key');
    const d=Object.getOwnPropertyDescriptor(value,k);
    if(!d||!('value' in d)) die('hostile property');
    out[k]=snapshotPlain(d.value,depth+1);
  } return out;
}
const freezeDeep=v=>{ if(v&&typeof v==='object'&&!Object.isFrozen(v)){for(const x of Object.values(v))freezeDeep(x);Object.freeze(v);} return v; };
function hashStr(s){let h=2166136261;for(let i=0;i<s.length;i++){h^=s.charCodeAt(i);h=Math.imul(h,16777619);}return(h>>>0).toString(16).padStart(8,'0');}
// 저장 무결성: revision/day/연대기(checkpoint·recordSeq·lastHash)·전체 상태를
// 하나의 해시로 결합한다. 변조 탐지용이며 인증/권위가 아니다(호스트 권위 별도).
function canonical(v){
  if(Array.isArray(v)) return '['+v.map(canonical).join(',')+']';
  if(v&&typeof v==='object')
    return '{'+Object.keys(v).sort().map(k=>JSON.stringify(k)+':'+canonical(v[k])).join(',')+'}';
  return JSON.stringify(v);
}
function hashWide(str){ // cyrb53 ×2 시드 — 32 hex
  const one=seed=>{
    let h1=0xdeadbeef^seed,h2=0x41c6ce57^seed;
    for(let i=0;i<str.length;i++){const ch=str.charCodeAt(i);
      h1=Math.imul(h1^ch,2654435761);h2=Math.imul(h2^ch,1597334677);}
    h1=Math.imul(h1^(h1>>>16),2246822507)^Math.imul(h2^(h2>>>13),3266489909);
    h2=Math.imul(h2^(h2>>>16),2246822507)^Math.imul(h1^(h1>>>13),3266489909);
    return (h2>>>0).toString(16).padStart(8,'0')+(h1>>>0).toString(16).padStart(8,'0');
  };
  return one(0)+one(1);
}
const integrityOf=payload=>hashWide(canonical(payload));
const SAVE_KEYS=['bonds','checkpointHash','day','definitionId','integrity',
  'lastHash','pending','recordSeq','records','revision','state','version'];
const RECORD_KINDS=new Set(['genesis','succession','year',
  ...[...EVENT_KINDS].map(k=>'event:'+k)]);
function rand01(seed,day,salt){let h=(seed^Math.imul(day+1,2654435761)^Math.imul(salt+1,40503))>>>0;h^=h>>>15;h=Math.imul(h,2246822519);h^=h>>>13;return(h>>>0)/4294967296;}

function parseDefinition(raw){
  const def=snapshotPlain(raw);
  if(!def||typeof def!=='object'||Array.isArray(def)) die('definition');
  const seed=int(def.seed??1,0,0xffffffff,'seed');
  if(!Array.isArray(def.agents)||def.agents.length<2||def.agents.length>MAX_AGENTS) die('agents');
  const agents=new Map();
  for(const a of def.agents){
    const aid=id(a.id,'agent id'); if(agents.has(aid)) die('duplicate agent');
    if(!ROLES.has(a.role)) die('agent role');
    agents.set(aid,{id:aid,name:label(a.name,'agent name'),faction:id(a.faction,'faction'),
      role:a.role,ageYears:int(a.ageYears??30,0,200,'ageYears'),
      lifespanYears:int(a.lifespanYears??80,20,300,'lifespanYears'),
      temperament:int(a.temperament??0,-100,100,'temperament')});
  }
  const bondKey=(x,y)=>cmp(x,y)<0?x+'|'+y:y+'|'+x;
  const bonds=new Map();
  for(const b of def.bonds??[]){
    if(!agents.has(b.a)||!agents.has(b.b)||b.a===b.b) die('bond pair');
    if(!BOND_KINDS.has(b.kind)) die('bond kind');
    const k=bondKey(b.a,b.b); if(bonds.has(k)) die('duplicate bond');
    if(bonds.size>=MAX_BONDS) die('too many bonds');
    bonds.set(k,{a:cmp(b.a,b.b)<0?b.a:b.b,b:cmp(b.a,b.b)<0?b.b:b.a,kind:b.kind,
      strength:int(b.strength??0,-100,100,'bond strength')});
  }
  const definitionId=hashStr(JSON.stringify({seed,agents:[...agents.values()],
    bonds:[...bonds.entries()].sort()}));
  return {seed,agents,bonds,bondKey,definitionId};
}

export function createArkaWorldSimV2(rawDefinition){
  const def=parseDefinition(rawDefinition);
  let day=0, revision=0, busy=false;
  const agentIds=[...def.agents.keys()].sort(cmp);
  // 인물 상태: 세대/나이/감정 4축(joy anger fear trust 각 -100..100)
  const state=new Map(agentIds.map(k=>[k,{generation:1,ageDays:def.agents.get(k).ageYears*DAYS_PER_YEAR,
    alive:true,emotion:{joy:0,anger:0,fear:0,trust:0}}]));
  const bonds=new Map([...def.bonds].map(([k,v])=>[k,{...v}]));
  const pending=[]; // 사건 연쇄 큐 {day,kind,a,b,causeSeq,depth}
  const records=[]; let recordSeq=0,lastHash='00000000',checkpointHash='00000000';
  const yearOf=d=>Math.floor(d/DAYS_PER_YEAR);

  function record(kind,actors,note,significance,causeSeq){
    const e={seq:recordSeq++,day,kind,actors:[...actors],note,
      significance:int(significance,0,100,'significance'),causeSeq:causeSeq??-1,
      prev:lastHash,hash:''};
    e.hash=hashStr([e.seq,e.day,kind,actors.join(','),note,e.significance,e.causeSeq,lastHash].join('|'));
    lastHash=e.hash; records.push(e);
    if(records.length>MAX_RECORDS){
      const ev=records.splice(0,records.length-MAX_RECORDS);
      for(const x of ev) checkpointHash=hashStr(checkpointHash+'|'+x.hash);
    } return e;
  }
  record('genesis',[],'관찰 시작',50,-1);
  const guard=fn=>{if(busy)die('reentrant');busy=true;try{return fn();}finally{busy=false;}};
  const bondOf=(a,b)=>bonds.get(def.bondKey(a,b));
  function adjustBond(a,b,delta,kind){
    const k=def.bondKey(a,b); let bd=bonds.get(k);
    if(!bd){ if(bonds.size>=MAX_BONDS) return null;
      bd={a:cmp(a,b)<0?a:b,b:cmp(a,b)<0?b:a,kind:kind??'ally',strength:0}; bonds.set(k,bd); }
    bd.strength=clamp(bd.strength+delta,-100,100); return bd;
  }
  function emote(aid,joy,anger,fear,trust){
    const e=state.get(aid).emotion;
    e.joy=clamp(e.joy+joy,-100,100); e.anger=clamp(e.anger+anger,-100,100);
    e.fear=clamp(e.fear+fear,-100,100); e.trust=clamp(e.trust+trust,-100,100);
  }
  function schedule(inDays,kind,a,b,causeSeq,depth){
    if(depth>8||pending.length>=MAX_PENDING) return; // 연쇄 깊이/큐 상한 — 폭주 방지
    pending.push({day:day+inDays,kind,a,b,causeSeq,depth});
    pending.sort((x,y)=>x.day-y.day||x.causeSeq-y.causeSeq||cmp(x.kind,y.kind));
  }
  // 사건 실행: 감정/관계 변화 + 후속 사건 연쇄(원인 seq 연결)
  function fireEvent(ev){
    const A=def.agents.get(ev.a), B=def.agents.get(ev.b);
    if(!state.get(ev.a).alive||!state.get(ev.b).alive) return;
    let note='',sig=30;
    switch(ev.kind){
      case 'festival': emote(ev.a,12,-4,-4,6);emote(ev.b,12,-4,-4,6);adjustBond(ev.a,ev.b,6);note=A.name+'·'+B.name+' 축제 동행';sig=35;
        schedule(180,'oath',ev.a,ev.b,ev.causeSeq,ev.depth+1); break;
      case 'oath': emote(ev.a,8,0,-6,18);emote(ev.b,8,0,-6,18);adjustBond(ev.a,ev.b,20,'oath');note=A.name+'·'+B.name+' 서약';sig=70; break;
      case 'duel': emote(ev.a,-4,20,8,-10);emote(ev.b,-4,20,8,-10);adjustBond(ev.a,ev.b,-18,'rival');note=A.name+'·'+B.name+' 결투';sig=75;
        schedule(90,'betrayal',ev.a,ev.b,ev.causeSeq,ev.depth+1); break;
      case 'betrayal': emote(ev.a,-20,30,15,-40);adjustBond(ev.a,ev.b,-45,'rival');note=B.name+'의 배신, '+A.name+' 분노';sig=90;
        schedule(60,'duel',ev.b,ev.a,ev.causeSeq,ev.depth+1); break;
      case 'rescue': emote(ev.a,20,-10,-20,35);emote(ev.b,10,0,-5,15);adjustBond(ev.a,ev.b,35,'ally');note=B.name+'이 '+A.name+'을 구함';sig=85;
        schedule(120,'oath',ev.a,ev.b,ev.causeSeq,ev.depth+1); break;
      case 'discovery': emote(ev.a,15,0,5,5);emote(ev.b,15,0,5,5);adjustBond(ev.a,ev.b,10);note=A.name+'·'+B.name+' 발견';sig=55;
        schedule(200,'festival',ev.a,ev.b,ev.causeSeq,ev.depth+1); break;
      case 'mourning': emote(ev.a,-25,-5,10,5);note=A.name+' 애도';sig=60; break;
    }
    const rec=record('event:'+ev.kind,[ev.a,ev.b],note,sig,ev.causeSeq);
    // 연쇄 후속의 cause를 방금 기록으로 갱신
    for(const p of pending) if(p.causeSeq===ev.causeSeq&&p.day>day&&p.depth===ev.depth+1) p.causeSeq=rec.seq;
  }
  function succession(aid){
    const a=def.agents.get(aid), s=state.get(aid);
    s.generation++; s.ageDays=18*DAYS_PER_YEAR; // 후계자 성인 승계
    s.emotion={joy:0,anger:0,fear:10,trust:0};
    // 관계 상속: 강도 절반으로 약화(세대교체 시 유대 재형성 필요)
    for(const bd of bonds.values()) if(bd.a===aid||bd.b===aid)
      bd.strength=Math.trunc(bd.strength/2);
    const rec=record('succession',[aid],a.name+' '+s.generation+'세대 승계',80,-1);
    // 승계는 애도와 서약 연쇄를 부른다
    const partner=[...bonds.values()].find(bd=>(bd.a===aid||bd.b===aid)&&bd.strength>10);
    if(partner) schedule(30,'mourning',partner.a===aid?partner.b:partner.a,aid,rec.seq,1);
  }
  function stepDay(){
    day++;
    // 1) 감정 감쇠(0으로 회귀) + 나이
    for(const aid of agentIds){ const s=state.get(aid); s.ageDays++;
      for(const k of['joy','anger','fear','trust'])
        s.emotion[k]-=Math.sign(s.emotion[k])*Math.min(Math.abs(s.emotion[k]),1);
    }
    // 2) 관계 표류: 같은 세력 +, 다른 세력 성격차 반영, 결정적
    const bondList=[...bonds.values()].sort((x,y)=>cmp(x.a+'|'+x.b,y.a+'|'+y.b));
    bondList.forEach((bd,i)=>{
      const same=def.agents.get(bd.a).faction===def.agents.get(bd.b).faction;
      const r=rand01(def.seed,day,7000+i);
      const drift=(r<0.02?(same?2:-2):0);
      bd.strength=clamp(bd.strength+drift,-100,100);
      if(bd.strength<=-80&&r<0.01) schedule(7,'duel',bd.a,bd.b,-1,0);
      if(bd.strength>=80&&r>=0.99) schedule(7,'oath',bd.a,bd.b,-1,0);
    });
    // 3) 자발 사건: 결정적 확률로 쌍 선택(연쇄의 씨앗)
    if(agentIds.length>=2&&rand01(def.seed,day,999)<0.01){
      const i=Math.floor(rand01(def.seed,day,1000)*agentIds.length)%agentIds.length;
      let j=Math.floor(rand01(def.seed,day,1001)*agentIds.length)%agentIds.length;
      if(j===i) j=(j+1)%agentIds.length;
      const kinds=[...EVENT_KINDS].filter(k=>k!=='mourning');
      const kind=kinds[Math.floor(rand01(def.seed,day,1002)*kinds.length)%kinds.length];
      schedule(0,kind,agentIds[i],agentIds[j],-1,0);
    }
    // 4) 예정 사건 실행(오늘 것 전부, 순서 결정적)
    const due=pending.filter(p=>p.day<=day);
    for(let i=pending.length-1;i>=0;i--) if(pending[i].day<=day) pending.splice(i,1);
    for(const ev of due) fireEvent(ev);
    // 5) 세대교체: 수명 도달 시 승계(연 1회 검사로 충분하나 결정성 위해 일 단위)
    for(const aid of agentIds){
      const a=def.agents.get(aid),s=state.get(aid);
      if(s.ageDays>=a.lifespanYears*DAYS_PER_YEAR) succession(aid);
    }
    if(day%DAYS_PER_YEAR===0) record('year',[],yearOf(day)+'년 관찰 기록',20,-1);
    revision++;
  }
  function advanceTo(targetDay,options){
    return guard(()=>{
      const opts=options===undefined?{}:snapshotPlain(options);
      const maxDays=int(opts.maxDays??MAX_ADVANCE,1,MAX_ADVANCE,'maxDays');
      int(targetDay,0,MAX_DAY,'targetDay');
      if(targetDay<day) die('day regression');
      const end=Math.min(targetDay,day+maxDays);
      while(day<end) stepDay();
      return freezeDeep({day,target:targetDay,complete:day===targetDay,remaining:targetDay-day,revision});
    });
  }
  // 관찰자 연대기: 중요도 임계 이상만, 원인 연쇄 추적 가능
  function chronicle(minSignificance){
    const min=int(minSignificance??50,0,100,'minSignificance');
    return freezeDeep(records.filter(r=>r.significance>=min)
      .map(r=>({...r,actors:[...r.actors]})));
  }
  function view(){
    return freezeDeep({version:VERSION,verified:VERIFIED,applied:APPLIED,day,
      year:yearOf(day),revision,
      agents:agentIds.map(aid=>{const a=def.agents.get(aid),s=state.get(aid);
        return{id:a.id,name:a.name,faction:a.faction,role:a.role,generation:s.generation,
          ageYears:Math.floor(s.ageDays/DAYS_PER_YEAR),alive:s.alive,emotion:{...s.emotion}};}),
      bonds:[...bonds.values()].sort((x,y)=>cmp(x.a+'|'+x.b,y.a+'|'+y.b)).map(b=>({...b})),
      pending:pending.map(p=>({...p})),
      records:records.map(r=>({...r,actors:[...r.actors]})),
      checkpointHash,lastHash,recordSeq});
  }
  function buildSavePayload(){
    return {version:VERSION,definitionId:def.definitionId,day,revision,
      state:agentIds.map(aid=>({id:aid,generation:state.get(aid).generation,
        ageDays:state.get(aid).ageDays,alive:state.get(aid).alive,
        emotion:{...state.get(aid).emotion}})),
      bonds:[...bonds.entries()].sort().map(([k,v])=>[k,{...v}]),
      pending:pending.map(p=>({...p})),
      records:records.map(r=>({...r,actors:[...r.actors]})),
      recordSeq,lastHash,checkpointHash};
  }
  function save(){
    const payload=buildSavePayload();
    return freezeDeep({...payload,integrity:integrityOf(payload)});
  }
  function restoreFrom(saved,expectedRevision){
    return guard(()=>{
      const s=snapshotPlain(saved);
      if(!s||typeof s!=='object'||Array.isArray(s)) die('save');
      if(s.version!==VERSION) die('save version');
      if(s.definitionId!==def.definitionId) die('save definition mismatch');
      // 알 수 없는/누락 필드는 거부 — 무결성 결합에서 빠지는 필드를 만들지 않는다.
      const keys=Object.keys(s).sort();
      if(keys.length!==SAVE_KEYS.length||keys.some((k,i)=>k!==SAVE_KEYS[i]))
        die('save fields');
      int(s.day,0,MAX_DAY,'save day');
      int(s.revision,0,Number.MAX_SAFE_INTEGER-1,'save revision');
      // revision과 day는 한 몸: genesis(day=0,rev=0) 후 매일 둘 다 +1.
      // 같은 revision으로 day만 되돌리는 시간 롤백은 여기서 닫힌다.
      if(s.revision!==s.day) die('save revision/day mismatch');
      if(expectedRevision!==undefined){
        int(expectedRevision,0,Number.MAX_SAFE_INTEGER-1,'expectedRevision');
        if(s.revision!==expectedRevision) die('save revision mismatch');
      }
      // 최신 권위는 현재 인스턴스: revision/day 어느 쪽도 뒤로 못 간다.
      if(s.revision<revision||s.day<day) die('save rollback forbidden');
      if(typeof s.integrity!=='string'||!/^[0-9a-f]{32}$/.test(s.integrity))
        die('save integrity hash format');
      const {integrity,...payload}=s;
      if(integrityOf(payload)!==integrity) die('save integrity hash mismatch');
      if(!Array.isArray(s.state)||s.state.length!==agentIds.length) die('save state');
      const nextState=new Map();
      for(const row of s.state){
        if(!def.agents.has(row.id)||nextState.has(row.id)) die('save agent');
        if(typeof row.alive!=='boolean') die('save alive');
        const e=row.emotion; if(!e||typeof e!=='object') die('save emotion');
        nextState.set(row.id,{generation:int(row.generation,1,10000,'generation'),
          ageDays:int(row.ageDays,0,300*DAYS_PER_YEAR,'ageDays'),alive:row.alive,
          emotion:{joy:int(e.joy,-100,100,'joy'),anger:int(e.anger,-100,100,'anger'),
            fear:int(e.fear,-100,100,'fear'),trust:int(e.trust,-100,100,'trust')}});
      }
      if(!Array.isArray(s.bonds)||s.bonds.length>MAX_BONDS) die('save bonds');
      const nextBonds=new Map();
      for(const pair of s.bonds){
        if(!Array.isArray(pair)||pair.length!==2) die('save bond pair');
        const[k,b]=pair;
        if(nextBonds.has(k)||!def.agents.has(b.a)||!def.agents.has(b.b)||
           cmp(b.a,b.b)>=0||def.bondKey(b.a,b.b)!==k||!BOND_KINDS.has(b.kind))
          die('save bond');
        nextBonds.set(k,{a:b.a,b:b.b,kind:b.kind,strength:int(b.strength,-100,100,'strength')});
      }
      if(!Array.isArray(s.pending)||s.pending.length>MAX_PENDING) die('save pending');
      int(s.recordSeq,0,Number.MAX_SAFE_INTEGER-1,'recordSeq');
      const nextPending=s.pending.map(p=>{
        if(!EVENT_KINDS.has(p.kind)||!def.agents.has(p.a)||!def.agents.has(p.b)) die('save pending event');
        // 예정 사건은 항상 미래(오늘 것은 이미 실행됨), cause는 기존 기록만 가리킨다.
        // 지평은 최대 200일이라 MAX_DAY 근처 저장도 자기 복원이 가능해야 한다.
        const causeSeq=int(p.causeSeq,-1,Number.MAX_SAFE_INTEGER-1,'causeSeq');
        if(causeSeq>=s.recordSeq) die('save pending causeSeq');
        return{day:int(p.day,s.day+1,MAX_DAY+200,'pending day'),kind:p.kind,a:p.a,b:p.b,
          causeSeq,depth:int(p.depth,0,8,'depth')};
      });
      // genesis 기록이 항상 있으므로 연대기는 비어 있을 수 없다.
      if(!Array.isArray(s.records)||s.records.length<1||s.records.length>MAX_RECORDS)
        die('save records');
      if(!/^[0-9a-f]{8}$/.test(s.lastHash??'')||!/^[0-9a-f]{8}$/.test(s.checkpointHash??'')) die('save hash');
      let prev=null,prevSeq=-1,prevDay=0; const nextRecords=[];
      for(const r of s.records){
        int(r.seq,0,Number.MAX_SAFE_INTEGER-1,'seq'); int(r.day,0,s.day,'record day');
        // append-only: seq는 빈틈 없이 연속, day는 단조 비감소.
        if(prev!==null&&r.seq!==prevSeq+1) die('record order');
        if(r.day<prevDay) die('record day order');
        prevDay=r.day;
        if(!Array.isArray(r.actors)||r.actors.length>MAX_AGENTS) die('actors');
        for(const actor of r.actors) if(!def.agents.has(actor)) die('actor');
        if(!RECORD_KINDS.has(r.kind)) die('kind');
        label(r.note,'note');
        int(r.significance,0,100,'significance');
        int(r.causeSeq,-1,Number.MAX_SAFE_INTEGER-1,'causeSeq');
        if(r.causeSeq>=r.seq) die('causeSeq order');
        const expect=hashStr([r.seq,r.day,r.kind,r.actors.join(','),r.note,r.significance,r.causeSeq,r.prev].join('|'));
        if(expect!==r.hash) die('record hash mismatch');
        if(prev!==null&&r.prev!==prev) die('chain broken');
        prev=r.hash;prevSeq=r.seq;
        nextRecords.push({seq:r.seq,day:r.day,kind:r.kind,actors:[...r.actors],note:r.note,
          significance:r.significance,causeSeq:r.causeSeq,prev:r.prev,hash:r.hash});
      }
      // checkpoint/recordSeq/보유 구간 결합: 밀려난 역사가 있으면 보유 구간은
      // 정확히 상한만큼이고 첫 seq가 그만큼 밀려 있으며, 없으면 genesis부터다.
      if(prev!==s.lastHash) die('lastHash mismatch');
      if(s.recordSeq!==prevSeq+1) die('recordSeq mismatch');
      const firstSeq=nextRecords[0].seq;
      if(firstSeq!==Math.max(0,s.recordSeq-MAX_RECORDS)||
         nextRecords.length!==Math.min(s.recordSeq,MAX_RECORDS))
        die('chronicle checkpoint mismatch');
      if(firstSeq===0&&(nextRecords[0].prev!=='00000000'||nextRecords[0].day!==0||
         s.checkpointHash!=='00000000'))
        die('chronicle checkpoint mismatch');
      // 기록 하한 결합: genesis + 연례 기록은 반드시 있다. 무결성 해시를
      // 재계산해 연대기를 비우거나 genesis만 남겨도 여기서 닫힌다.
      const fullYears=Math.floor(s.day/DAYS_PER_YEAR);
      if(s.recordSeq<1+fullYears||
         nextRecords[nextRecords.length-1].day<fullYears*DAYS_PER_YEAR)
        die('chronicle checkpoint mismatch');
      // day=0 저장은 정의가 정한 초기 상태와 정확히 같아야 한다.
      if(s.day===0){
        const initialState=agentIds.map(aid=>({id:aid,generation:1,
          ageDays:def.agents.get(aid).ageYears*DAYS_PER_YEAR,alive:true,
          emotion:{joy:0,anger:0,fear:0,trust:0}}));
        if(nextRecords.length!==1||nextRecords[0].kind!=='genesis'||
           nextPending.length!==0||
           canonical(s.state)!==canonical(initialState)||
           canonical([...nextBonds.entries()].sort())!==
             canonical([...def.bonds.entries()].sort()))
          die('save initial state mismatch');
      }
      // 같은 revision이면 현재 상태와 바이트 단위로 같은 저장만 허용한다.
      // 같은 revision의 다른 상태로 교체하는 것은 최신 권위 위반이다.
      if(s.revision===revision&&canonical(payload)!==canonical(buildSavePayload()))
        die('save same-revision state mismatch');
      day=s.day;revision=s.revision;
      for(const[k,v]of nextState) state.set(k,v);
      bonds.clear();for(const[k,v]of nextBonds)bonds.set(k,v);
      pending.length=0;pending.push(...nextPending);
      records.length=0;records.push(...nextRecords);
      recordSeq=s.recordSeq;lastHash=s.lastHash;checkpointHash=s.checkpointHash;
      return freezeDeep({day,revision,restored:true});
    });
  }
  return freezeDeep({advanceTo,view,save,restoreFrom,chronicle,
    get day(){return day;},get revision(){return revision;},
    get definitionId(){return def.definitionId;}});
}
export function restoreArkaWorldSimV2(rawDefinition,saved,expectedRevision){
  const sim=createArkaWorldSimV2(rawDefinition);
  sim.restoreFrom(saved,expectedRevision); return sim;
}
