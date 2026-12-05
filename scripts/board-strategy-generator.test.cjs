const {analyze}=require('./board-strategy-generator.js'),{test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const sample=process.env.CKQ_TEST_REPLAY_CSV;
const columns=['대회 ID','팀원 이름','전략 방법','전략 버전','판단일','체결일','종목','매매','체결가(USD)','수량','실현수익률(%)','판단 시 5일 등락률(%)','판단 종가','판단 20일 이동평균'];
const id=(d)=>new Date(Date.UTC(2024,0,1+d)).toISOString().slice(0,10);
function dataset(valuesA,valuesB) {
 const acc=[columns.join(',')];
 for(const [team,values] of [['팀1',valuesA],['팀2',valuesB]]){
  for(let i=0;i<values.length;i++){
   const day=i*4;
   acc.push(['대회-1',team,'검증조건','v1',id(day),id(day+1),'AAPL','매수',100,2,'','1.0',101,100].join(','));
   acc.push(['대회-1',team,'검증조건','v1',id(day+2),id(day+3),'AAPL','매도',101,2,values[i],'1.0',101,100].join(','));
  }
 }
 return acc.join('\n');
}
test('actual replay sample only reports its three closed positions, no best strategy claim',{skip:!sample},()=>{
 const r=analyze(fs.readFileSync(sample,'utf8'));
 assert.equal(r.groups.length,1);assert.equal(r.groups[0].count,3);assert.equal(r.groups[0].wins,1);
 assert.equal(r.open,1);assert.equal(r.chosen,null);
});
test('one competition produces one candidate selected on discovery periods, never switched using holdout',()=>{
 const a=Array(40).fill(2);a.fill(-3,28);
 const b=Array(40).fill(1);b.fill(50,28);
 const r=analyze(dataset(a,b));
 assert.equal(r.competition,'대회-1');assert.equal(r.groups.length,2);
 assert.equal(r.chosen.team,'팀1');assert.equal(r.chosen.trainCount,28);assert.equal(r.chosen.testCount,12);
 assert.equal(r.chosen.trainMean,2);assert.equal(r.chosen.testMean,-3);assert.equal(r.chosen.status,'검증 보류');
});
test('does not merge two competitions, malformed files or mismatched rows',()=>{
 const d=dataset([1],[2]);
 assert.throws(()=>analyze(d.replace('대회-1,팀2','대회-2,팀2')),/여러 대회/);
 assert.throws(()=>analyze('날짜,값\n1,2'),/체결기록 CSV/);
 assert.throws(()=>analyze('"file'),/따옴표/);
 const wrong=d.replace(',매도,101,2,1,',',매도,101,1,1,');
 assert.equal(analyze(wrong).excluded,1);
});
test('an exact duplicated record counts only once',()=>{
 let d=dataset([2],[]), last=d.split('\n').at(-1); const a=analyze(d+'\n'+last);
 assert.equal(a.groups[0].count,1);assert.equal(a.duplicates,1);
});
const {compare}=require('./board-strategy-generator.js');
function card(name,mean=1,date='2024-04-07'){
 return {format:1,kind:'paper_research_hypothesis',competition:name,discoveryCutoff:'2024-03-01',lastExit:date,
 candidate:{team:'테스트',version:'v1',condition:'원래 조건',testCount:10,testMean:mean,status:'추가 검증 후보'}};
}
test('ranking only runs on distinct eligible competitions and matching time and conditions',()=>{
 assert.equal(compare([card('1회'),card('2회',2)],false).top,null);
 assert.equal(compare([card('1회'),card('2회',2,'2024-04-08')],true).top,null);
 assert.equal(compare([card('1회'),card('2회',2)],true).top.competition,'2회');
 assert.equal(compare([card('1회'),card('1회')],true).list.length,1);
 assert.throws(()=>compare([card('1회'),card('1회',2)],true),/같은 대회/);
});
