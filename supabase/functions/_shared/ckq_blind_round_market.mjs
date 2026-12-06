// Server only. Persist one private round snapshot; never send the snapshot to a browser.
export const ROUND_DAYS = 20;
export const DAY_MS = 30_000;
const ALIASES = 'ABCDEFGHIJ';
const PERIODS = [5, 20, 60, 120, 240];
const WARMUP = 239;

export function parseScannerArchive(source) {
  const match = /^window\.MARKET\s*=\s*(\{[\s\S]*\})\s*;?\s*$/.exec(source.trim());
  if (!match) throw new Error('Invalid scanner archive');
  return JSON.parse(match[1]);
}

export function prepareMarketRound(archive, firstDate, random = globalThis.crypto) {
  const {dates, tickers, series} = archive;
  const start = dates.indexOf(firstDate);
  if (start < WARMUP || start + ROUND_DAYS > dates.length) throw new Error('Incomplete market window');
  const begin = start - WARMUP, end = start + ROUND_DAYS;
  const calendar = dates.slice(start, end);
  const windowDates = dates.slice(begin, end);
  if (windowDates.some((date,i) => !/^\d{4}-\d{2}-\d{2}$/.test(date) || (i > 0 && date <= windowDates[i-1]))) {
    throw new Error('Invalid market calendar');
  }
  const eligible = [];
  const codes = new Set();
  for (const item of tickers) {
    const {t: ticker, r: rank} = item;
    if (!Number.isInteger(rank) || rank < 1 || rank > 100 || typeof ticker !== 'string' || codes.has(ticker)) continue;
    const s = Object.hasOwn(series, ticker) ? series[ticker] : null;
    if (!s || !Number.isInteger(s.off) || s.off < 0 || s.off > begin) continue;
    const rows = [];
    for (let i = begin - s.off; i < end - s.off; i++) {
      const o = s.o?.[i], h = s.h?.[i], l = s.l?.[i], c = s.c?.[i], v = s.v?.[i];
      if (![o,h,l,c,v].every(x => Number.isFinite(x) && x > 0) || h < Math.max(o,c) || l > Math.min(o,c)) break;
      rows.push({open:o, high:h, low:l, close:c});
    }
    if (rows.length !== WARMUP + ROUND_DAYS) continue;
    codes.add(ticker);
    const candles = rows.slice(WARMUP).map((bar, day) => ({
      day: day + 1, ...bar,
      averages: PERIODS.map(p => rows.slice(WARMUP+day-p+1, WARMUP+day+1).reduce((sum,x)=>sum+x.close,0)/p)
    }));
    eligible.push({ticker, name:item.nk || item.n || ticker, candles});
  }
  if (eligible.length < ALIASES.length) throw new Error('Not enough verified market series');
  const draws = new Uint32Array(1), symbols = [];
  for (const alias of ALIASES) {
    const limit = Math.floor(2**32/eligible.length)*eligible.length;
    do { random.getRandomValues(draws); } while (draws[0] >= limit);
    const [row] = eligible.splice(draws[0] % eligible.length, 1);
    symbols.push({alias,...row});
  }
  return {calendar,symbols};
}

// The caller passes server time only, never a client parameter.
export function marketView(round, startsAtMs, nowMs) {
  if (!Number.isSafeInteger(startsAtMs) || !Number.isSafeInteger(nowMs)) throw new Error('Invalid server clock');
  const elapsed = nowMs - startsAtMs;
  const dayIndex = Math.floor(elapsed/DAY_MS);
  if (elapsed < 0) return {status:'waiting', startsAtMs};
  if (dayIndex >= ROUND_DAYS) {
    return {status:'ended', day:ROUND_DAYS,
      calendar:[...round.calendar], symbols:round.symbols.map(({alias,ticker,name,candles})=>({alias,ticker,name,candles:structuredClone(candles)}))};
  }
  return {status:'open', day:dayIndex+1, nextAtMs:startsAtMs+(dayIndex+1)*DAY_MS,
    symbols:round.symbols.map(({alias,candles})=>({alias, open:candles[dayIndex].open, history:structuredClone(candles.slice(0,dayIndex))}))};
}
