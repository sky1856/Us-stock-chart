// Experimental VCP validation only; not production trading logic.
// Run: node research/vcp-validation.cjs [index.html]
// Fixed current universe: survivorship bias. No slippage; close-triggered next-open stops.
// Contraction is a two-window range proxy, not full swing segmentation. 251 bars/year.
// Training / recent windows are exploratory, not independent confirmatory tests.
function validate(m){
const avg=(a,i,n)=>{let s=0;for(let j=i-n+1;j<=i;j++){if(!Number.isFinite(a[j])||a[j]<=0)return NaN;s+=a[j]}return s/n};
const range=(s,a,b)=>{let h=-Infinity,l=Infinity;for(let j=a;j<=b;j++){if(!(s.h[j]>0&&s.l[j]>0))return [NaN,NaN];h=Math.max(h,s.h[j]);l=Math.min(l,s.l[j])}return [h,l]};
const profiles=[{id:"balanced",ratio:.8,tight:.08,dry:.9,vol:1.2,depth:.35,ext:.05},{id:"strict",ratio:.65,tight:.06,dry:.8,vol:1.5,depth:.30,ext:.03},{id:"elite",ratio:.55,tight:.045,dry:.7,vol:2,depth:.25,ext:.03}];
const ts=m.tickers.filter(t=>t.t!=="QQQ"&&t.kind!=="crypto"&&m.series[t.t]).map(t=>t.t),N=m.dates.length,q=m.series.QQQ;
const signals=profiles.map(()=>Array.from({length:N},()=>[]));
for(const t of ts){const s=m.series[t];for(let i=252;i<s.c.length-1;i++){let g=i+s.off;if(g>=N-1)continue;let c=s.c[i],a=avg(s.c,i,50),b=avg(s.c,i,150),d=avg(s.c,i,200),dp=avg(s.c,i-20,200);if(!(c>a&&a>b&&b>d&&d>dp&&q.c[g]>avg(q.c,g,200)))continue;let [hi,lo]=range(s,i-251,i);if(!(c>=lo*1.3&&c>=hi*.75&&c/s.c[i-63]>q.c[g]/q.c[g-63]))continue;let p=i-60;for(let j=p+1;j<i;j++)if(s.h[j]>s.h[p])p=j;let pivot=s.h[p],n=i-p;if(!(n>=12&&c>pivot&&s.c[i-1]<=pivot))continue;let mid=p+Math.floor(n/2),[h1,l1]=range(s,p,mid-1),[h2,l2]=range(s,mid,i-1),[ht,lt]=range(s,i-10,i-1),v50=avg(s.v,i-1,50),v5=avg(s.v,i-1,5),vr=s.v[i]/v50,cr=((h2-l2)/h2)/((h1-l1)/h1),tight=(ht-lt)/ht,depth=(pivot-Math.min(l1,l2))/pivot;
for(let z=0;z<profiles.length;z++){let x=profiles[z];if(cr<=x.ratio&&tight<=x.tight&&v5/v50<=x.dry&&vr>=x.vol&&depth<=x.depth&&c/pivot-1<=x.ext&&c>=s.o[i])signals[z][g].push({t,pivot,lt,score:vr/cr,ext:x.ext})}
}}
function run(z,first,last){let cash=100000,peak=cash,mdd=0,positions={},done=[],entries=0,partials=0,logs=[];const fee=.0003;for(let g=first;g<=last;g++){for(let [t,p] of Object.entries(positions)){let s=m.series[t],i=g-s.off,o=s.o[i],c=s.c[i];if(!(o>0&&c>0))continue;if(p.exit||p.part){let qty=p.exit?p.qty:Math.floor(p.qty/2);if(qty>0){let net=qty*o*(1-fee);cash+=net;p.proceeds+=net;p.qty-=qty;p.sales.push({date:m.dates[g],price:o,qty,reason:p.exit?"exit":"partial",net});if(!p.exit){partials++;p.took=true;p.stop=Math.max(p.stop,p.entry)}}p.part=false;if(p.qty===0){done.push(p.proceeds-p.cost);logs.push({ticker:t,buyDate:p.date,buyPrice:p.entry,buyQty:p.initialQty,cost:p.cost,sales:p.sales,holdingDays:g-p.start,pnl:p.proceeds-p.cost,returnPct:(p.proceeds/p.cost-1)*100});delete positions[t];continue}}}
for(let a of (signals[z][g-1]||[]).slice().sort((a,b)=>b.score-a.score)){if(positions[a.t]||Object.keys(positions).length>=10)continue;let s=m.series[a.t],i=g-s.off,o=s.o[i];if(!(o>=a.pivot&&o<=a.pivot*(1+a.ext)))continue;let stop=Math.max(a.lt*.995,o*.93);if(!(stop<o))continue;let eq=cash+Object.entries(positions).reduce((v,[t,p])=>v+p.qty*(m.series[t].o[g-m.series[t].off]||p.entry),0);let qty=Math.floor(Math.min(cash/(o*(1+fee)),eq*.1/(o*(1+fee)),eq*.005/(o-stop)));if(qty<1)continue;let cost=qty*o*(1+fee);cash-=cost;positions[a.t]={qty,entry:o,stop,cost,proceeds:0,took:false,date:m.dates[g],start:g,initialQty:qty,sales:[]};entries++}
let eq=cash;for(let [t,p] of Object.entries(positions)){let s=m.series[t],i=g-s.off,c=s.c[i];if(!(c>0))c=p.entry;eq+=c*p.qty;if(c<=p.stop||(p.took&&c<avg(s.c,i,20)&&s.c[i-1]<avg(s.c,i-1,20)))p.exit=true;else if(!p.took&&c>=p.entry*1.2)p.part=true}
peak=Math.max(peak,eq);mdd=Math.min(mdd,eq/peak-1);
if(g===last){let gain=done.filter(x=>x>0).reduce((a,b)=>a+b,0),loss=-done.filter(x=>x<0).reduce((a,b)=>a+b,0);return {from:m.dates[first],to:m.dates[last],ret:+((eq/100000-1)*100).toFixed(2),mdd:+(mdd*100).toFixed(2),entries,closed:done.length,open:Object.keys(positions).length,win:done.length?+(100*done.filter(x=>x>0).length/done.length).toFixed(1):null,pf:loss?+(gain/loss).toFixed(2):null,realized:+done.reduce((a,b)=>a+b,0).toFixed(2),partials,logs}}}}
let end=N-1;return {asOf:m.asOf,tickers:ts.length,profiles:profiles.map((x,z)=>({profile:x,windows:[2,3,5].map(y=>run(z,N-y*251,end)),train:run(z,252,N-2*251-1),signals:signals[z].reduce((a,b)=>a+b.length,0)}))};
}
const fs=require('node:fs');
const html=fs.readFileSync(process.argv[2]||'index.html','utf8');
const line=html.split('\n').find(x=>x.startsWith('<script>window.MARKET='));
if(!line)throw Error('Embedded MARKET data missing');
const market=JSON.parse(line.slice(line.indexOf('=')+1,line.lastIndexOf('}')+1));
console.log(JSON.stringify(validate(market),null,2));
