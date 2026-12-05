/* Local-only, evidence-based strategy screening for the paper-trade board. */
(function (root) {
  'use strict';
  var HEADERS=['팀원 이름','전략 방법','전략 버전','판단일','체결일','종목','매매','체결가(USD)','수량','실현수익률(%)'];
  function readRows(raw) {
    if(typeof raw!=='string'||raw.length>5242880) throw Error('5MB 이하의 CSV 파일을 선택해 주세요.');
    raw=raw.replace(/^\uFEFF/,'');var data=[], row=[], cell='', quoted=false, closed=false;
    function col(){row.push(cell);cell='';closed=false;}
    function line(){col();if(row.some(function(x){return x!=='';}))data.push(row);row=[];}
    for(var i=0;i<raw.length;i++){
      var c=raw[i];
      if(quoted){if(c==='"'){if(raw[i+1]==='"'){cell+='"';i++;}else{quoted=false;closed=true;}}else cell+=c;continue;}
      if(c===','){col();continue;}
      if(c==='\n'||c==='\r'){if(c==='\r'&&raw[i+1]==='\n')i++;line();continue;}
      if(c==='"'&&!cell&&!closed){quoted=true;continue;}
      if(c==='"'||closed) throw Error('CSV 따옴표 형식을 확인해 주세요.');
      cell+=c;
    }
    if(quoted)throw Error('닫히지 않은 따옴표가 있어요.');
    if(cell||closed||row.length)line();
    if(!data.length||data.length>25001)throw Error('최대 25,000건까지 비교할 수 있어요.');
    return data;
  }
  function day(x){return /^\d{4}-\d{2}-\d{2}$/.test(x)&&Number.isFinite(Date.parse(x))&&new Date(x).toISOString().slice(0,10)===x;}
  function num(x){return typeof x==='string'&&x.trim()!==''&&Number.isFinite(Number(x))?Number(x):null;}
  function mean(rows){return rows.length?rows.reduce(function(n,r){return n+r.ret;},0)/rows.length:null;}
  var filters=[
    {label:'원래 조건 그대로',keep:function(){return true;}},
    {label:'진입 판단일의 5일 등락률이 0% 이상일 때만',keep:function(t){return t.five!==null&&t.five>=0;}},
    {label:'판단 종가가 20일선 위 2% 이내일 때만',keep:function(t){return t.gap!==null&&t.gap>=0&&t.gap<=2;}}
  ];
  function analyze(raw) {
    var data=readRows(raw), header=data.shift().map(function(x){return x.trim();}), ix=new Map(header.map(function(x,i){return [x,i];}));
    if(ix.size!==header.length||HEADERS.some(function(x){return !ix.has(x);}))
      throw Error('체결기록 CSV가 필요해요. 팀원 이름, 전략 버전, 판단일, 체결일, 종목, 매매, 수량, 실현수익률 머리글을 확인해 주세요.');
    var competitions=ix.has('대회 ID')?Array.from(new Set(data.map(function(r){return (r[ix.get('대회 ID')]||'').trim();}))):[];
    if(competitions.length>1)throw Error('여러 대회가 섞였어요. 대회별로 파일을 나눠서 선택해 주세요.');
    var competition=competitions[0]?competitions[0].slice(0,80):null;
    var rows=[], seen=new Set(), ignored=0, duplicate=0;
    data.forEach(function(r,i){
      if(r.length!==header.length){ignored++;return;}
      var get=function(x){return (r[ix.get(x)]||'').trim();};
      var sig=JSON.stringify(r);if(seen.has(sig)){duplicate++;return;}seen.add(sig);
      var who=get('팀원 이름'), method=get('전략 방법'), version=get('전략 버전'), date=get('체결일'), signal=get('판단일');
      var ticker=get('종목'), side=get('매매'), units=num(get('수량')), price=num(get('체결가(USD)')), ret=num(get('실현수익률(%)'));
      if(!who||!method||!version||!day(date)||!day(signal)||signal>=date||!['매수','매도'].includes(side)||
         !/^[A-Z0-9.-]{1,15}$/.test(ticker)||!(units>0)||!(price>0)||(side==='매도'&&(ret===null||ret < -100))){ignored++;return;}
      var close=num(get('판단 종가')), avg=num(get('판단 20일 이동평균'));
      rows.push({i:i,who:who.slice(0,72),method:method.slice(0,180),version:version.slice(0,80),key:JSON.stringify([who,method,version]),
        date:date,signal:signal,ticker:ticker,side:side,units:units,ret:ret,five:num(get('판단 시 5일 등락률(%)')),
        gap:close>0&&avg>0?(close/avg-1)*100:null,bench:num(get('같은 기간 QQQ 등락률(%)'))});
    });
    rows.sort(function(a,b){return a.date.localeCompare(b.date)||a.i-b.i;});
    var positions=new Map(), groups=new Map(), excluded=0;
    rows.forEach(function(r){
      var id=JSON.stringify([r.key,r.ticker]), pos=positions.get(id);
      if(r.side==='매수'){
        if(pos){pos=null;excluded++;}else if(!positions.has(id))pos=r;
        positions.set(id,pos);return;
      }
      if(!pos||pos.date>=r.date||Math.abs(pos.units-r.units)>1e-8){if(positions.has(id))positions.delete(id);excluded++;return;}
      positions.delete(id);
      if(!groups.has(r.key))groups.set(r.key,{key:r.key,who:r.who,method:r.method,version:r.version,trades:[]});
      groups.get(r.key).trades.push({entry:pos.date,entrySignal:pos.signal,exit:r.date,ret:r.ret,five:pos.five,gap:pos.gap,bench:r.bench});
    });
    var result=[], pool=[];
    var exitDays=Array.from(new Set(Array.from(groups.values()).flatMap(function(g){return g.trades.map(function(t){return t.exit;});}))).sort();
    var cutoff=exitDays[Math.max(0,Math.floor(exitDays.length*.7)-1)]||'';
    groups.forEach(function(g){
      var all=g.trades;
      var train=all.filter(function(t){return t.exit<=cutoff;});
      var holdout=all.filter(function(t){return t.entrySignal>cutoff;});
      var variants=filters.filter(function(h,i){return !i||all.every(function(t){return i===1?t.five!==null:t.gap!==null;});});
      // Eligibility depends only on sample coverage and discovery scores, never on validation returns.
      if(train.length>=10&&holdout.length>=8){
        variants.forEach(function(h,i){
          var subset=train.filter(h.keep);
          if(subset.length>=10)pool.push({h:h,i:i,g:g,train:subset,avg:mean(subset),holdout:holdout});
        });
      }
      var paired=all.filter(function(x){return x.bench!==null;});
      result.push({who:g.who,method:g.method,version:g.version,count:all.length,wins:all.filter(function(x){return x.ret>0;}).length,
        avg:mean(all),qqqDelta:paired.length?paired.reduce(function(n,x){return n+x.ret-x.bench;},0)/paired.length:null,
        trainN:train.length,testN:holdout.length});
    });
    pool.sort(function(a,b){return b.avg-a.avg||b.train.length-a.train.length||a.i-b.i||a.g.key.localeCompare(b.g.key);});
    var best=pool[0],chosen=null;
    if(best){
      var validation=best.holdout.filter(best.h.keep), scored=mean(validation), baseline=mean(best.holdout), baseRule=best.h===filters[0];
      chosen={team:best.g.who,method:best.g.method,version:best.g.version,condition:best.h.label,
        trainCount:best.train.length,trainMean:best.avg,testCount:validation.length,testMean:scored,
        originalTestCount:best.holdout.length,originalTestMean:baseline,status:validation.length>=8&&scored>0&&(baseRule||scored>baseline)?'추가 검증 후보':'검증 보류'};
    }
    var end=exitDays.at(-1)||'';
    return {competition:competition,cutoff:cutoff,lastExit:end,groups:result,chosen:chosen,
      excluded:excluded+ignored,duplicates:duplicate,open:Array.from(positions.values()).filter(Boolean).length};

  }
  function compare(cards, sameConditions) {
    var unique=new Map();
    if(!Array.isArray(cards)||cards.length>15)throw Error('후보 카드는 한 번에 15개까지 비교할 수 있어요.');
    cards.forEach(function(x){
      if(!x||x.format!==1||x.kind!=='paper_research_hypothesis'||typeof x.competition!=='string'||!x.competition.trim()||
         !day(x.discoveryCutoff)||!day(x.lastExit)||x.discoveryCutoff>=x.lastExit||!x.candidate||
         typeof x.candidate.team!=='string'||typeof x.candidate.version!=='string'||typeof x.candidate.condition!=='string'||
         !Number.isSafeInteger(x.candidate.testCount)||x.candidate.testCount<0||
         !(x.candidate.testMean===null||Number.isFinite(x.candidate.testMean)))throw Error('이 게시판에서 내려받은 후보 카드 JSON만 선택해 주세요.');
      if(unique.has(x.competition)&&JSON.stringify(unique.get(x.competition))!==JSON.stringify(x))
        throw Error('같은 대회의 서로 다른 카드가 있어요. 최종 후보 한 개만 골라 주세요.');
      unique.set(x.competition,x);
    });
    var list=Array.from(unique.values());
    if(list.length<2)return {list:list,top:null,reason:'서로 다른 대회의 후보 카드가 두 개 이상 필요해요.'};
    var first=list[0];
    if(!list.every(function(x){return x.discoveryCutoff===first.discoveryCutoff&&x.lastExit===first.lastExit;}))
      return {list:list,top:null,reason:'검증 기간이 달라 1위를 매기지 않았어요. 같은 기간으로 다시 검증해 주세요.'};
    if(!sameConditions)return {list:list,top:null,reason:'거래비용·종목 범위 등 검증 조건이 같은지 확인해야 비교합니다.'};
    var ranked=list.filter(function(x){return x.candidate.status==='추가 검증 후보'&&x.candidate.testCount>=8&&x.candidate.testMean>0;})
      .sort(function(a,b){return b.candidate.testMean-a.candidate.testMean||b.candidate.testCount-a.candidate.testCount;});
    return {list:list,top:ranked.length>=2?ranked[0]:null,reason:ranked.length>=2?'':'검증 조건을 통과한 후보가 두 개 미만이에요.'};
  }
  if(typeof module==='object'&&module.exports)module.exports={analyze:analyze,compare:compare};
  if(!root.document)return;
  var d=root.document, btn=d.querySelector('[data-ib-strategy-open]'),panel=d.getElementById('ibStrategy');
  if(!btn||!panel)return;
  var input=panel.querySelector('input'),status=panel.querySelector('[data-sg-status]'),result=panel.querySelector('[data-sg-result]'),
      exportBtn=panel.querySelector('[data-sg-export]'),rev=0,summary=null;
  var fmt=function(x){return x===null?'—':(x>0?'+':'')+x.toFixed(2)+'%';};
  btn.addEventListener('click',function(){panel.hidden=!panel.hidden;btn.setAttribute('aria-expanded',String(!panel.hidden));});
  exportBtn.addEventListener('click',function(){
    if(!summary)return;
    var link=d.createElement('a'),url=root.URL.createObjectURL(new Blob([JSON.stringify(summary,null,2)],{type:'application/json'}));
    link.href=url;link.download='전략후보-'+summary.lastExit+'.json';d.body.append(link);link.click();link.remove();
    setTimeout(function(){root.URL.revokeObjectURL(url);},1000);
  });
  input.addEventListener('change',async function(){
    var v=++rev,f=input.files&&input.files[0];result.replaceChildren();summary=null;exportBtn.hidden=true;
    if(!f){status.textContent='체결기록 CSV를 선택하세요.';return;}
    if(f.size>5242880){status.textContent='5MB 이하의 CSV 파일을 선택해 주세요.';return;}
    status.textContent='검증 후보를 계산하는 중…';
    try{
      var report=analyze(await f.text());if(v!==rev)return;
      status.textContent=report.groups.length?'전략별 검증 결과 '+report.groups.length+'개':'짝이 맞는 매수·매도 기록이 없어요.';
      status.textContent+=' · 미청산 '+report.open+'건 · 제외 '+report.excluded+'건 · 중복 '+report.duplicates+'건';
      var choice=d.createElement('article'), label=d.createElement('h4'), details=d.createElement('p');
      var name=report.competition?'대회 '+report.competition:'선택한 파일의 대회';
      label.textContent=name+' · 후보 한 개';
      if(report.chosen){
        var c=report.chosen;
        details.textContent=c.status+' · '+c.team+' / '+c.version+' · '+c.condition
          +' · 앞 기간 '+c.trainCount+'건 '+fmt(c.trainMean)+' · 뒤 기간 '+c.testCount+'건 '+fmt(c.testMean)
          +' (기존 조건 '+c.originalTestCount+'건 '+fmt(c.originalTestMean)+')';
        summary={format:1,competition:report.competition||f.name.slice(0,100),kind:'paper_research_hypothesis',discoveryCutoff:report.cutoff,lastExit:report.lastExit,candidate:c,
          limits:'독립 계좌 재생 전 후보. CSV에 있는 청산 거래의 조건 비교이며 투자 권유가 아닙니다.'};
        exportBtn.hidden=false;
      }else details.textContent='표본 부족으로 후보를 정하지 않았어요. 앞 기간의 정상 청산 최소 10건과 뒤 기간 최소 8건이 필요합니다.';
      choice.append(label,details);result.append(choice);
      report.groups.slice(0,20).forEach(function(g){
        var card=d.createElement('article'),head=d.createElement('h4'),metric=d.createElement('p');
        head.textContent=g.who+' · '+g.version;
        metric.textContent=g.method+' · 청산 '+g.count+'건 중 수익 '+g.wins+'건 · 평균 실현수익률 '+fmt(g.avg)+(g.qqqDelta===null?'':' · 같은 기간 QQQ 대비 '+g.qqqDelta.toFixed(2)+'%p');
        card.append(head,metric);result.append(card);
      });
    }catch(e){if(v===rev)status.textContent=e.message;}
  });
  var cardsInput=panel.querySelector('[data-sg-compare-input]'), confirmed=panel.querySelector('[data-sg-same-conditions]');
  var comparison=panel.querySelector('[data-sg-compare-result]'), cr=0;
  async function paintComparison(){
    var seq=++cr, files=Array.from(cardsInput.files||[]);comparison.replaceChildren();
    if(!files.length)return;
    try{
      if(files.some(function(f){return f.size>65536;}))throw Error('후보 카드 파일은 각각 64KB 이하여야 해요.');
      var cards=await Promise.all(files.map(async function(f){return JSON.parse(await f.text());}));
      if(seq!==cr)return;
      var x=compare(cards,confirmed.checked), title=d.createElement('p');
      title.textContent=x.top?'최종판 1위 후보 · '+x.top.competition+' / '+x.top.candidate.team+' / '+x.top.candidate.version
        +' · 동일 검증 기간 평균 실현수익률 '+fmt(x.top.candidate.testMean)+'. 새 기간에서 다시 확인할 후보입니다.':x.reason;
      comparison.append(title);
      x.list.forEach(function(card){
        var p=d.createElement('p'),c=card.candidate;
        p.textContent=card.competition+' · '+c.team+' / '+c.version+' · '+c.testCount+'건 · '+fmt(c.testMean)+' · '+c.condition;
        comparison.append(p);
      });
      if(x.top){var note=d.createElement('p');note.textContent='전략을 합칠 때는 두 규칙의 충돌·거래비용을 포함해 새 시뮬에서 따로 비교하세요. 이 화면은 결합 성과를 추정하지 않습니다.';comparison.append(note);}
    }catch(e){if(seq===cr)comparison.textContent=e.message;}
  }
  cardsInput.addEventListener('change',paintComparison);
  confirmed.addEventListener('change',paintComparison);
})(typeof window==='object'?window:globalThis);
