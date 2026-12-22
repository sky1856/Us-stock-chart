// 다크뮤즈엔진 v2.2.1 콘텐츠 생성·밸런스 시뮬레이션 레이어
// 순수 로직, import 0, deps 주입, fail-closed, 결정론(Math.random 금지)
export const MODULE_ID = 'dark_muse_content_balance';
export const MODULE_VERSION = '2.2.1';
export const BLOCK_META = Object.freeze({ id: MODULE_ID, version: MODULE_VERSION, kind: 'pure', deps: Object.freeze([]) });

const MAX_ABS = 1e12;
const fail = (reason) => ({ ok: false, reason });

// descriptor 스냅샷: getter 미실행, sparse/프로토타입 키/거대 수치 거부
function snap(v, depth = 0) {
  if (depth > 8) return undefined;
  if (v === null || typeof v === 'string' || typeof v === 'boolean') return v;
  if (typeof v === 'number') return Number.isFinite(v) && Math.abs(v) <= MAX_ABS ? v : undefined;
  if (Array.isArray(v)) {
    if (v.length > 10000) return undefined;
    const out = [];
    for (let i = 0; i < v.length; i++) {
      const d = Object.getOwnPropertyDescriptor(v, i);
      if (!d || !('value' in d)) return undefined; // sparse/getter 거부
      const s = snap(d.value, depth + 1);
      if (s === undefined) return undefined;
      out.push(s);
    }
    return out;
  }
  if (typeof v === 'object') {
    const proto = Object.getPrototypeOf(v);
    if (proto !== Object.prototype && proto !== null) return undefined;
    const out = {};
    for (const k of Object.keys(v)) {
      if (k === '__proto__' || k === 'constructor' || k === 'prototype') return undefined;
      const d = Object.getOwnPropertyDescriptor(v, k);
      if (!d || !('value' in d)) return undefined;
      const s = snap(d.value, depth + 1);
      if (s === undefined) return undefined;
      out[k] = s;
    }
    return out;
  }
  return undefined;
}
function input(raw) {
  const s = snap(raw);
  return s && typeof s === 'object' && !Array.isArray(s) ? s : null;
}
const isId = (s) => typeof s === 'string' && /^[a-z0-9][a-z0-9_-]{0,63}$/.test(s);

// 은화 십진 문자열/숫자 -> 1e8 단위 BigInt (287.20896 정밀도 보존)
function silverUnits(v) {
  let s;
  if (typeof v === 'number') { if (!Number.isFinite(v) || v < 0) return null; s = String(v); }
  else if (typeof v === 'string') s = v.trim();
  else return null;
  const m = /^(\d{1,12})(?:\.(\d{1,8}))?$/.exec(s);
  if (!m) return null;
  return BigInt(m[1]) * 100000000n + BigInt((m[2] || '').padEnd(8, '0'));
}
function unitsToSilver(u) { // BigInt 1e8 단위 -> 십진 문자열
  const neg = u < 0n; const a = neg ? -u : u;
  const whole = a / 100000000n; const frac = String(a % 100000000n).padStart(8, '0').replace(/0+$/, '');
  return (neg ? '-' : '') + whole.toString() + (frac ? '.' + frac : '');
}
// 유리수 num/den (den>0) -> 소수 12자리 문자열
function ratioToDecimal(num, den) {
  const neg = num < 0n; const a = neg ? -num : num;
  const whole = a / den; let rem = a % den; let frac = '';
  for (let i = 0; i < 12 && rem !== 0n; i++) { rem *= 10n; frac += (rem / den).toString(); rem %= den; }
  frac = frac.replace(/0+$/, '');
  return (neg && (whole !== 0n || frac) ? '-' : '') + whole.toString() + (frac ? '.' + frac : '');
}

function rng(seed) { // xorshift32 결정론
  let s = (seed >>> 0) || 0x9e3779b9;
  return () => { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; };
}

// 절차적 던전: 방 배치 + 순차 복도 연결로 연결성 보장, BFS 검증
export function planDungeon(raw) {
  const inp = input(raw); if (!inp) return fail('input-shape');
  const { seed, width, height, roomCount } = inp;
  if (!Number.isInteger(seed) || seed < 0 || seed > 0xffffffff) return fail('seed');
  if (!Number.isInteger(width) || width < 12 || width > 200) return fail('width');
  if (!Number.isInteger(height) || height < 12 || height > 200) return fail('height');
  if (!Number.isInteger(roomCount) || roomCount < 2 || roomCount > 64) return fail('room-count');
  const rand = rng(seed);
  const rooms = [];
  for (let tries = 0; rooms.length < roomCount && tries < roomCount * 200; tries++) {
    const w = 3 + Math.floor(rand() * 5), h = 3 + Math.floor(rand() * 5);
    const x = 1 + Math.floor(rand() * (width - w - 1)), y = 1 + Math.floor(rand() * (height - h - 1));
    if (rooms.some(r => x < r.x + r.w + 1 && x + w + 1 > r.x && y < r.y + r.h + 1 && y + h + 1 > r.y)) continue;
    rooms.push({ id: rooms.length, x, y, w, h, cx: x + (w >> 1), cy: y + (h >> 1) });
  }
  if (rooms.length < roomCount) return fail('rooms-unplaced');
  const grid = Array.from({ length: height }, () => new Array(width).fill('#'));
  for (const r of rooms) for (let y = r.y; y < r.y + r.h; y++) for (let x = r.x; x < r.x + r.w; x++) grid[y][x] = '.';
  const corridors = [];
  for (let i = 1; i < rooms.length; i++) { // 순차 연결 => 전체 연결 보장
    const a = rooms[i - 1], b = rooms[i];
    let x = a.cx, y = a.cy;
    while (x !== b.cx) { grid[y][x] = '.'; x += Math.sign(b.cx - x); }
    while (y !== b.cy) { grid[y][x] = '.'; y += Math.sign(b.cy - y); }
    grid[y][x] = '.';
    corridors.push({ from: a.id, to: b.id });
  }
  // BFS 연결성 검증
  const seen = new Set([rooms[0].cy * width + rooms[0].cx]);
  const q = [[rooms[0].cx, rooms[0].cy]];
  while (q.length) {
    const [x, y] = q.pop();
    for (const [dx, dy] of [[1,0],[-1,0],[0,1],[0,-1]]) {
      const nx = x + dx, ny = y + dy, k = ny * width + nx;
      if (nx < 0 || ny < 0 || nx >= width || ny >= height || seen.has(k) || grid[ny][nx] !== '.') continue;
      seen.add(k); q.push([nx, ny]);
    }
  }
  const allConnected = rooms.every(r => seen.has(r.cy * width + r.cx));
  if (!allConnected) return fail('disconnected');
  let floor = 0; for (const row of grid) for (const c of row) if (c === '.') floor++;
  return { ok: true, seed, width, height, rooms, corridors, allConnected, floorTiles: floor,
    start: { x: rooms[0].cx, y: rooms[0].cy }, exit: { x: rooms[rooms.length - 1].cx, y: rooms[rooms.length - 1].cy },
    rows: grid.map(r => r.join('')) };
}

// 드롭 테이블: 확률 합 정확히 100% 검증, 기대값·분산 (은화 정밀도 보존)
export function analyzeDropTable(raw) {
  const inp = input(raw); if (!inp) return fail('input-shape');
  const { entries, rolls } = inp;
  if (!Array.isArray(entries) || entries.length < 1 || entries.length > 256) return fail('entries');
  if (!Number.isInteger(rolls) || rolls < 1 || rolls > 1000000) return fail('rolls');
  const ids = new Set(); let bpsSum = 0;
  let expNum = 0n; // sum(bps * valueUnits), 기대값 = expNum / (10000 * 1e8) 은화
  let expSqNum = 0n; // sum(bps * valueUnits^2)
  const parsed = [];
  for (const e of entries) {
    if (!e || typeof e !== 'object' || !isId(e.id) || ids.has(e.id)) return fail('entry-id');
    ids.add(e.id);
    if (typeof e.chancePct !== 'number' || e.chancePct < 0 || e.chancePct > 100) return fail('chance');
    const bps = Math.round(e.chancePct * 100);
    if (Math.abs(e.chancePct * 100 - bps) > 1e-9) return fail('chance-precision'); // 소수 2자리까지
    const units = silverUnits(e.valueSilver);
    if (units === null) return fail('value-silver');
    bpsSum += bps;
    expNum += BigInt(bps) * units;
    expSqNum += BigInt(bps) * units * units;
    parsed.push({ id: e.id, chancePct: e.chancePct, valueSilver: unitsToSilver(units) });
  }
  if (bpsSum !== 10000) return fail('chance-sum-not-100');
  // 분산 = E[X^2] - E[X]^2, 은화^2 단위 유리수
  const varNum = expSqNum * 10000n - expNum * expNum; // / (10000^2 * 1e16)
  const variance = ratioToDecimal(varNum, 100000000n * 10000000000000000n);
  const expectedPerRoll = ratioToDecimal(expNum, 10000n * 100000000n);
  const expectedTotal = ratioToDecimal(expNum * BigInt(rolls), 10000n * 100000000n);
  return { ok: true, entries: parsed, rolls, chanceSumPct: 100,
    expectedSilverPerRoll: expectedPerRoll, expectedSilverTotal: expectedTotal,
    varianceSilverSq: variance, stdDevSilver: Math.sqrt(Number(variance)) };
}

// 경제 인플레이션: 소스/싱크 균형 시뮬레이션
export function simulateEconomy(raw) {
  const inp = input(raw); if (!inp) return fail('input-shape');
  const { initialSilver, days, players, sources, sinks } = inp;
  const init = silverUnits(initialSilver); if (init === null) return fail('initial-silver');
  if (!Number.isInteger(days) || days < 1 || days > 3650) return fail('days');
  if (!Number.isInteger(players) || players < 1 || players > 1000000) return fail('players');
  const sumFlow = (list, name) => {
    if (!Array.isArray(list) || list.length > 128) return null;
    const ids = new Set(); let total = 0n;
    for (const f of list) {
      if (!f || typeof f !== 'object' || !isId(f.id) || ids.has(f.id)) return null;
      ids.add(f.id);
      const u = silverUnits(f.perPlayerPerDaySilver);
      if (u === null) return null;
      total += u;
    }
    return total;
  };
  const src = sumFlow(sources), snk = sumFlow(sinks);
  if (src === null || snk === null) return fail('flows');
  const netPerDay = (src - snk) * BigInt(players);
  const finalUnits = init + netPerDay * BigInt(days);
  if (finalUnits < 0n) return fail('economy-negative');
  const ratio = src === 0n ? null : Number(snk) / Number(src);
  // 통화량 변화율(기간 총량)과 물가 상승률은 다른 지표다. 물가 상승률은
  // priceIndex {start,end}를 준 경우에만 계산하고, 없으면 null로 구분한다.
  const moneySupplyChangePct = init === 0n ? null
    : Number(finalUnits - init) / Number(init) * 100;
  const moneySupplyGrowthPerDayPct = init === 0n || finalUnits === 0n ? null
    : (Math.pow(Number(finalUnits) / Number(init), 1 / days) - 1) * 100;
  let priceInflationPct = null;
  if (inp.priceIndex !== undefined) {
    const pi = inp.priceIndex;
    if (!pi || typeof pi !== 'object' || typeof pi.start !== 'number'
      || typeof pi.end !== 'number' || pi.start <= 0 || pi.end <= 0) return fail('price-index');
    priceInflationPct = (pi.end / pi.start - 1) * 100;
  }
  // 판정은 유출/유입 비율과 기간 통화량 증가율을 함께 본다(DOT 반례:
  // 비율 0.9여도 30일에 통화량 +300%면 balanced가 아니다).
  const SUPPLY_BAND_PCT = 20;
  const verdictReasons = [];
  if (ratio !== null && ratio < 0.8) verdictReasons.push('sink-source-ratio-low');
  if (ratio !== null && ratio > 1.2) verdictReasons.push('sink-source-ratio-high');
  if (moneySupplyChangePct !== null && moneySupplyChangePct > SUPPLY_BAND_PCT)
    verdictReasons.push('money-supply-growth-high');
  if (moneySupplyChangePct !== null && moneySupplyChangePct < -SUPPLY_BAND_PCT)
    verdictReasons.push('money-supply-shrink-high');
  if (init === 0n && netPerDay > 0n) verdictReasons.push('money-supply-from-zero');
  let verdict;
  if (src === 0n && snk === 0n) verdict = 'static';
  else if (verdictReasons.some((r) => r.endsWith('low') || r === 'money-supply-growth-high'
    || r === 'money-supply-from-zero')) verdict = 'inflation-risk';
  else if (verdictReasons.length > 0 || src === 0n) verdict = 'deflation-risk';
  else verdict = 'balanced';
  return { ok: true, days, players,
    sourcePerDaySilver: unitsToSilver(src * BigInt(players)),
    sinkPerDaySilver: unitsToSilver(snk * BigInt(players)),
    netPerDaySilver: unitsToSilver(netPerDay),
    initialSilver: unitsToSilver(init), finalSilver: unitsToSilver(finalUnits),
    sinkSourceRatio: ratio, moneySupplyChangePct, moneySupplyGrowthPerDayPct,
    priceInflationPct, verdict, verdictReasons };
}

// 난이도 곡선 검증: 단조성·성장률 상한·스파이크 탐지
export function validateDifficultyCurve(raw) {
  const inp = input(raw); if (!inp) return fail('input-shape');
  const { points } = inp;
  const maxGrowthPct = inp.maxGrowthPct === undefined ? 60 : inp.maxGrowthPct;
  if (!Array.isArray(points) || points.length < 2 || points.length > 512) return fail('points');
  if (typeof maxGrowthPct !== 'number' || maxGrowthPct <= 0 || maxGrowthPct > 1000) return fail('max-growth');
  const issues = []; let prev = null;
  for (const p of points) {
    if (!p || typeof p !== 'object' || !Number.isInteger(p.level) || p.level < 1) return fail('point-level');
    if (typeof p.power !== 'number' || p.power <= 0) return fail('point-power');
    const reward = silverUnits(p.rewardSilver); if (reward === null) return fail('point-reward');
    if (prev) {
      if (p.level <= prev.level) return fail('level-order');
      const growthPct = (p.power / prev.power - 1) * 100;
      if (p.power < prev.power) issues.push({ level: p.level, kind: 'power-decrease', growthPct });
      else if (growthPct > maxGrowthPct) issues.push({ level: p.level, kind: 'power-spike', growthPct });
      if (reward < prev.reward) issues.push({ level: p.level, kind: 'reward-decrease' });
    }
    prev = { level: p.level, power: p.power, reward };
  }
  return { ok: true, valid: issues.length === 0, issues, levels: points.length };
}

// 밸런스 이상치: 은화당 파워 비율의 중앙값/MAD 기반 탐지
export function detectBalanceOutliers(raw) {
  const inp = input(raw); if (!inp) return fail('input-shape');
  const { items } = inp;
  const threshold = inp.threshold === undefined ? 3.5 : inp.threshold;
  if (!Array.isArray(items) || items.length < 3 || items.length > 1024) return fail('items');
  if (typeof threshold !== 'number' || threshold <= 0 || threshold > 100) return fail('threshold');
  const ids = new Set(); const ratios = [];
  for (const it of items) {
    if (!it || typeof it !== 'object' || !isId(it.id) || ids.has(it.id)) return fail('item-id');
    ids.add(it.id);
    if (typeof it.power !== 'number' || it.power <= 0) return fail('item-power');
    const cost = silverUnits(it.costSilver);
    if (cost === null || cost === 0n) return fail('item-cost');
    ratios.push({ id: it.id, ratio: it.power / (Number(cost) / 1e8) });
  }
  const sorted = ratios.map(r => r.ratio).sort((a, b) => a - b);
  const median = sorted.length % 2 ? sorted[sorted.length >> 1]
    : (sorted[sorted.length / 2 - 1] + sorted[sorted.length / 2]) / 2;
  const devs = ratios.map(r => Math.abs(r.ratio - median)).sort((a, b) => a - b);
  const mad = devs.length % 2 ? devs[devs.length >> 1]
    : (devs[devs.length / 2 - 1] + devs[devs.length / 2]) / 2;
  const outliers = [];
  for (const r of ratios) {
    const score = mad === 0 ? (r.ratio === median ? 0 : Infinity) : 0.6745 * Math.abs(r.ratio - median) / mad;
    if (score > threshold) outliers.push({ id: r.id, powerPerSilver: r.ratio,
      score: score === Infinity ? 'inf' : score, kind: r.ratio > median ? 'overpowered' : 'underpowered' });
  }
  return { ok: true, medianPowerPerSilver: median, mad, outliers, checked: items.length };
}
