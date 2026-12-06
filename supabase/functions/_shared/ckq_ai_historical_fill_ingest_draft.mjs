/**
 * STAGING ONLY: map actual historical-market AI-team fills; no wiring to a
 * browser, database, wallet, real account, board or scanner. Never fabricate
 * fills from HQ_SIM aggregates. Only a trusted server loader may call this.
 */
const SOURCES = ['hq_ai_team_historical_market'];
const SHA = /^[a-f0-9]{64}$/;
const KEY = /^[A-Za-z0-9][A-Za-z0-9_.:-]{0,79}$/;
const SYMBOL = /^[A-Z][A-Z0-9.-]{0,15}$/;
const ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;
const strictTime = x => typeof x === 'string' && ISO.test(x) &&
  Number.isFinite(Date.parse(x)) && new Date(x).toISOString() === x;
const reject = (reason) => { throw new TypeError(reason); };

/**
 * input: {source, runId, datasetSha256, engineSha256, fills:[...]}
 * expected: persisted authoritative manifest, never copied from untrusted input.
 * Must resolve artifact content hash/signature externally before calling.
 */
export function mapVerifiedAiHistoricalFills(input, expected) {
  if (!expected || expected.verifiedMarketRun !== true ||
      !input || !SOURCES.includes(input.source) || input.source !== expected.source ||
      !KEY.test(input.runId ?? '') || input.runId !== expected.runId ||
      !SHA.test(input.datasetSha256 ?? '') || input.datasetSha256 !== expected.datasetSha256 ||
      !SHA.test(input.engineSha256 ?? '') || input.engineSha256 !== expected.engineSha256 ||
      !strictTime(expected.periodStartUtc) || !strictTime(expected.periodEndUtc) ||
      expected.periodStartUtc > expected.periodEndUtc ||
      !Array.isArray(expected.teamIds) || !expected.teamIds.length ||
      expected.teamIds.some(x => typeof x !== 'string' || !KEY.test(x))) reject('unverified_manifest');
  if (!Array.isArray(input.fills) || input.fills.length > 10000 ||
      !Number.isSafeInteger(expected.fillCount) || expected.fillCount !== input.fills.length) {
    reject('missing_or_unexpected_fills');
  }
  const seen = new Map();
  const teams = new Set(expected.teamIds);
  for (const f of input.fills) {
    if (!f || typeof f.executionId !== 'string' || !KEY.test(f.executionId) ||
        !teams.has(f.teamId) || typeof f.symbol !== 'string' || !SYMBOL.test(f.symbol) ||
        !['buy','sell'].includes(f.side) || f.orderStatus !== 'filled' ||
        f.instrumentKind !== 'market_equity' || f.executionMode !== 'historical_simulation' ||
        !strictTime(f.executedAtUtc) || f.executedAtUtc < expected.periodStartUtc ||
        f.executedAtUtc > expected.periodEndUtc ||
        !Number.isSafeInteger(f.quantityMicros) || f.quantityMicros <= 0 ||
        !Number.isSafeInteger(f.priceMicrosUsd) || f.priceMicrosUsd <= 0 ||
        !Number.isSafeInteger(f.feeMicrosUsd) || f.feeMicrosUsd < 0) reject('invalid_fill');
    // Fixed projection; no cash, positions, account identifiers or game rewards.
    const row = { source: input.source, run_id: input.runId, execution_id: f.executionId,
      team_id: f.teamId, symbol: f.symbol, side: f.side, executed_at: f.executedAtUtc,
      quantity_micros: f.quantityMicros, price_micros_usd: f.priceMicrosUsd,
      fee_micros_usd: f.feeMicrosUsd, dataset_sha256: input.datasetSha256,
      engine_sha256: input.engineSha256 };
    if (seen.has(f.executionId)) reject('duplicate_execution_in_artifact');
    seen.set(f.executionId, row);
  }
  // In DB: unique(source, run_id, execution_id). Exact retry no-op; mismatch is
  // a rollback, never an update. Run layer verifies immutable artifacts.
  return [...seen.values()].sort((a,b) =>
    a.execution_id < b.execution_id ? -1 : a.execution_id > b.execution_id ? 1 : 0);
}
