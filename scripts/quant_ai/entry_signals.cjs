'use strict';

const fs = require('node:fs');
const { vcpScan, VCP_P } = require('../engine.js');

const seriesByTicker = JSON.parse(fs.readFileSync(0, 'utf8'));
const states = Object.fromEntries(Object.entries(seriesByTicker).map(([ticker, bars]) => {
  if (bars.c.length <= VCP_P.lookback) return [ticker, 'unknown'];

  const signal = vcpScan(bars);
  if (!signal.tt) return [ticker, 'none'];
  if (signal.state === '돌파') return [ticker, 'breakout'];
  if (signal.state === '임박') return [ticker, 'near'];
  if (signal.breakRecent) return [ticker, 'recent'];
  if (signal.state === '베이스' && (signal.contracted || signal.tight)) return [ticker, 'base'];
  return [ticker, 'none'];
}));

process.stdout.write(JSON.stringify(states));
