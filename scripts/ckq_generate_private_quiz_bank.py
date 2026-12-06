"""Create a private seed from the game's public historical archive, never commit seed output."""
import json, math, random, re, sys
from pathlib import Path
raw=Path(sys.argv[1]).read_text().strip()
match=re.fullmatch(r'window\.MARKET\s*=\s*(\{.*\})\s*;?',raw,re.S)
assert match,'invalid archive header'
m=json.loads(match[1])
dates=m['dates']
rng=random.SystemRandom()
pool=[[],[],[]]
for stock in m['tickers']:
    t=stock['t']
    if not (isinstance(stock.get('r'),int) and 1<=stock['r']<=100 and re.fullmatch(r'[A-Z0-9.^-]{1,12}',t)) or t not in m['series']:continue
    s=m['series'][t]; offset=s['off']
    if not isinstance(offset,int) or offset<0:continue
    n=min(len(s[k]) for k in 'ohlc')
    picks=list(range(283,min(n-10,len(dates)-offset-10)));rng.shuffle(picks)
    for j in picks[:20]:
        first=j-44
        windows={k:s[k][first:j+1] for k in 'ohlc'}
        warm=s['c'][first-239:j+1]
        fwd={k:s[k][j+1:j+11] for k in 'hlc'}
        if any(not isinstance(x,(int,float)) or not math.isfinite(x) or x<=0 for x in warm+sum(windows.values(),[])+sum(fwd.values(),[])):continue
        if any(not (l<=min(o,c)<=max(o,c)<=h) for o,h,l,c in zip(*(windows[k] for k in 'ohlc'))):continue
        top=max(windows['h'][-20:]);bottom=min(windows['l'][-20:])
        up=[(i+1,v) for i,v in enumerate(fwd['h']) if v>top*1.002]
        dn=[(i+1,v) for i,v in enumerate(fwd['l']) if v<bottom*.998]
        # Exclude conflicting patterns and borderline non-breakouts from the question bank.
        if (up and dn) or (not up and max(fwd['h'])>top) or (not dn and min(fwd['l'])<bottom):continue
        answer=0 if up else 1 if dn else 2
        k,hit=(up or dn or [(10,fwd['c'][-1])])[0]
        windows['ma']={str(p):[round(sum(warm[i+240-p:i+240])/p,2) for i in range(45)] for p in (5,20,60,120,240)}
        result={'t':t,'d':dates[offset+j],'res':top,'sup':bottom,'k':k,'hit':hit,'pct':round(100*(fwd['c'][-1]/windows['c'][-1]-1),2)}
        if not re.fullmatch(r'\d{4}-\d{2}-\d{2}',result['d']):continue
        pool[answer].append((windows,result,answer))
assert min(map(len,pool))>=24,list(map(len,pool))
items=sum([rng.sample(p,24) for p in pool],[]);rng.shuffle(items)
def q(obj):return "'" + json.dumps(obj,separators=(',',':')).replace("'","''") + "'::jsonb"
print('insert into ckq_game_round_private.quiz_question_bank(blind,result,correct) values')
print(',\n'.join(f'({q(b)},{q(r)},{a})' for b,r,a in items))
print('on conflict(result) do nothing;')
