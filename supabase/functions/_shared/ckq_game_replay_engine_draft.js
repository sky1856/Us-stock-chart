/** Game-only historical replay. Use server time and a server-held source; never ship the full tape to players. */
const GAME_DAY_MS = 30000;
const GAME_REPLAY_FEE_BPS = 10;

function replayCents(value) { return Math.round(value * 100); }
function replayRoundIndex(startMs, nowMs) {
  if (!Number.isFinite(nowMs) || !Number.isFinite(startMs)) throw Error("invalid_clock");
  return Math.floor((nowMs - startMs) / GAME_DAY_MS);
}
function replayValidate(tape) {
  if (!Array.isArray(tape) || tape.length < 2 || tape.length > 252) throw Error("invalid_tape");
  tape.forEach(function (b, i) {
    if (!b || !/^\d{4}-\d{2}-\d{2}$/.test(b.date) || (i && b.date <= tape[i-1].date) ||
      ![b.open,b.close,b.high,b.low].every(x => typeof x === "number" && Number.isFinite(x) && x > 0) ||
      b.low > Math.min(b.open,b.close) || b.high < Math.max(b.open,b.close)) throw Error("invalid_bar");
  });
  return tape;
}
function replayStart(id, stakeCents, startMs, tape) {
  replayValidate(tape);
  if (!/^[a-zA-Z0-9_-]{8,64}$/.test(id) ||
      !Number.isSafeInteger(stakeCents) || stakeCents <= 0 || stakeCents > 100000000 ||
      !Number.isSafeInteger(startMs)) throw Error("invalid_session");
  return {id, stakeCents, startMs, cash:stakeCents, shares:0, cursor:-1, pending:null,
    fills:[], closed:false, outcome:null};
}
function replayAdvance(prev, tape, nowMs) {
  const elapsed = replayRoundIndex(prev.startMs,nowMs);
  if (elapsed < 0 || prev.closed) return prev;
  const cap = Math.min(elapsed,tape.length - 1);
  let n = {...prev,fills:prev.fills.slice()};
  while (n.cursor < cap) {
    n.cursor++;
    const o = n.pending;
    if (!o || o.at !== n.cursor) continue;
    n.pending = null;
    const price = tape[n.cursor].open, gross = replayCents(price * o.qty);
    if (!Number.isSafeInteger(gross) || gross <= 0) throw Error("invalid_execution_price");
    const fee = Math.round(gross * GAME_REPLAY_FEE_BPS / 10000);
    const ok = o.side === "buy" ? gross + fee <= n.cash : o.qty <= n.shares && gross >= fee;
    if (ok) {
      n.cash += o.side === "buy" ? -(gross + fee) : gross - fee;
      n.shares += o.side === "buy" ? o.qty : -o.qty;
    }
    n.fills.push({side:o.side,qty:o.qty,date:tape[n.cursor].date,price,fee:ok?fee:0,status:ok?"filled":"rejected"});
  }
  if (elapsed >= tape.length) {
    const last = tape[tape.length - 1];
    if (n.shares) {
      const gross = replayCents(last.close * n.shares);
      const fee = Math.round(gross * GAME_REPLAY_FEE_BPS / 10000);
      n.fills.push({side:"sell",qty:n.shares,date:last.date,price:last.close,fee,status:"closed_at_round_end"});
      n.cash += gross - fee; n.shares = 0;
    }
    n.closed = true; n.pending = null;
    n.outcome = {key:n.id, gameWalletCreditCents:n.cash, pnlCents:n.cash - n.stakeCents};
  }
  return n;
}
function replayPlace(prev, tape, nowMs, side, qty) {
  const n = replayAdvance(prev,tape,nowMs);
  if (n.closed || n.cursor < 0 || n.cursor >= tape.length - 1) throw Error("order_window_closed");
  if (n.pending) throw Error("one_order_per_game_day");
  if ((side !== "buy" && side !== "sell") || !Number.isSafeInteger(qty) || qty < 1 || qty > 100000) throw Error("invalid_order");
  if (side === "sell" && qty > n.shares) throw Error("short_not_supported");
  return {...n,pending:{side,qty,at:n.cursor+1}};
}
function replayView(prev, tape, nowMs) {
  const n = replayAdvance(prev,tape,nowMs);
  const b = n.cursor >= 0 && !n.closed ? tape[n.cursor] : null;
  return {
    id:n.id,closed:n.closed, cash:n.cash, shares:n.shares,
    current:b ? {date:b.date,open:b.open} : null,
    nextAt:b ? n.startMs+(n.cursor+1)*GAME_DAY_MS : null,
    history:tape.slice(Math.max(0,n.cursor-20),n.closed?tape.length:Math.max(0,n.cursor))
      .map((d)=>({date:d.date,open:d.open,high:d.high,low:d.low,close:d.close})),
    pending:n.pending ? {side:n.pending.side,qty:n.pending.qty} : null,
    fills:n.fills.slice(), outcome:n.outcome
  };
}


/** Per-season alias data is server-private until a season expires. */
function createBlindSeason(id, startMs, origin, members) {
  if (!/^[a-zA-Z0-9_-]{8,64}$/.test(id) || !Number.isSafeInteger(startMs) ||
      typeof origin !== "string" || !/^[a-f0-9]{64}$/.test(origin) ||
      !Array.isArray(members) || members.length !== 10) throw Error("invalid_blind_season");
  let dates = null, symbols = new Set();
  const choices = members.map(function (item, i) {
    if (!item || !/^[A-Z0-9.-]{1,15}$/.test(item.ticker) || symbols.has(item.ticker) ||
        !Array.isArray(item.tape) || item.tape.length !== 20) throw Error("invalid_blind_member");
    symbols.add(item.ticker);
    const tape = replayValidate(item.tape).map(function (bar) {
      return Object.freeze({date:bar.date,open:bar.open,high:bar.high,low:bar.low,close:bar.close});
    });
    const calendar = tape.map(x=>x.date).join("|");
    if (!dates) dates = calendar;
    if (calendar !== dates) throw Error("calendar_mismatch");
    return Object.freeze({alias:String.fromCharCode(65+i),ticker:item.ticker,tape:Object.freeze(tape)});
  });
  return Object.freeze({id,startMs,origin,choices:Object.freeze(choices)});
}
function blindPublicSeason(season, nowMs) {
  const i = replayRoundIndex(season.startMs,nowMs);
  const ended = i >= 20;
  return {
    id:season.id, day:i<0?0:Math.min(i+1,20), totalDays:20, ended,
    nextAt:ended?null:season.startMs+(i<0?0:i+1)*GAME_DAY_MS,
    choices:season.choices.map(m=>ended?{alias:m.alias,ticker:m.ticker}:{alias:m.alias}),
    source:ended?season.origin:null
  };
}
function blindJoin(season, playerRunId, alias, stakeCents, nowMs) {
  const i = replayRoundIndex(season.startMs,nowMs);
  if (i >= 19) throw Error("too_late_to_join");
  const m = season.choices.find(x=>x.alias===alias);
  if (!m) throw Error("invalid_stock_choice");
  return {seasonId:season.id,alias,account:replayStart(playerRunId,stakeCents,season.startMs,m.tape)};
}
function blindTrade(season, player, nowMs, side, qty) {
  if (player.seasonId!==season.id) throw Error("invalid_season_binding");
  const m = season.choices.find(x=>x.alias===player.alias);
  if (!m) throw Error("invalid_stock_choice");
  return {...player,account:replayPlace(player.account,m.tape,nowMs,side,qty)};
}
function blindView(season, player, nowMs) {
  if (player.seasonId!==season.id) throw Error("invalid_season_binding");
  const m = season.choices.find(x=>x.alias===player.alias);
  if (!m) throw Error("invalid_stock_choice");
  const snapshot = replayView(player.account,m.tape,nowMs);
  if (snapshot.closed) return {...snapshot,alias:m.alias,ticker:m.ticker,source:season.origin};
  const index = new Map(m.tape.map((x,i)=>[x.date,i+1]));
  function mask(row) {
    if (!row) return row;
    const {date,...rest}=row;
    return {...rest,day:index.get(date)};
  }
  return {...snapshot,alias:m.alias,current:mask(snapshot.current),
    history:snapshot.history.map(mask),fills:snapshot.fills.map(mask)};
}


/** Private selection from the analyzer's own OHLC archive. Seed disclosed only after a season closes. */
function pickAnalyzerWindow(market, seed, basePoolCount=100) {
  if (!market || !Array.isArray(market.dates) || !Array.isArray(market.tickers) ||
      !market.series || !Number.isInteger(seed) || seed < 0 || seed > 4294967295 ||
      ![10,30,50,100].includes(basePoolCount)) throw Error("invalid_archive");
  const dates=market.dates, finalIdx=dates.lastIndexOf(market.asOf);
  const candidates=Array.from(new Set(market.tickers.filter(x=>x && Number.isInteger(x.r) &&
     x.r>0 && x.r<=basePoolCount && typeof x.t==="string" && /^[A-Z0-9.-]{1,15}$/.test(x.t) &&
     market.series[x.t] && (!market.series[x.t].cal || market.series[x.t].cal==="stock" || market.series[x.t].cal==="us"))
    .map(x=>x.t))).sort();
  if (finalIdx<19 || candidates.length<10) throw Error("insufficient_archive");
  let state=seed>>>0;
  function random() {
    state=(state+0x6D2B79F5)>>>0;
    let v=Math.imul(state^(state>>>15),state|1);
    v^=v+Math.imul(v^(v>>>7),v|61);
    return ((v^(v>>>14))>>>0)/4294967296;
  }
  function shuffled(input) {
    const a=input.slice();
    for(let i=a.length-1;i>0;i--){
      const j=Math.floor(random()*(i+1));
      [a[i],a[j]]=[a[j],a[i]];
    }
    return a;
  }
  const starts=shuffled(Array.from({length:finalIdx-18},(_,i)=>i));
  for (const start of starts) {
    const eligible=[];
    for (const ticker of shuffled(candidates)) {
      const s=market.series[ticker], off=Number.isSafeInteger(s.off)?s.off:0;
      if (start<off || (s.lastReal && dates[start+19]>s.lastReal)) continue;
      let tape=[];
      for (let j=start;j<start+20;j++) {
        const z=j-off, bar={date:dates[j],open:s.o?.[z],high:s.h?.[z],low:s.l?.[z],close:s.c?.[z]};
        if (![bar.open,bar.high,bar.low,bar.close].every(p=>typeof p==="number"&&Number.isFinite(p)&&p>0) ||
          bar.low>Math.min(bar.open,bar.close)||bar.high<Math.max(bar.open,bar.close)) break;
        tape.push(bar);
      }
      if(tape.length===20)eligible.push({ticker,tape});
      if(eligible.length===10)break;
    }
    if(eligible.length===10){
      return {seed,start:dates[start],end:dates[start+19],members:eligible,rankingBasis:"analyzer_snapshot"};
    }
  }
  throw Error("no_complete_twenty_day_window");
}

export {pickAnalyzerWindow, createBlindSeason, blindPublicSeason, blindJoin, blindTrade, blindView};
