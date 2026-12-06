import { mapVerifiedAiHistoricalFills } from '../../supabase/functions/_shared/ckq_ai_historical_fill_ingest_draft.mjs';

const RUN_KEY = /^[A-Za-z0-9][A-Za-z0-9_.:-]{0,79}$/;
const PUBLIC_CATEGORY=Object.freeze({'trend-v1':'trend','pullback-v1':'pullback','benchmark-v1':'benchmark','crew-short-rebound-v1':'short_rebound','crew-short-breakout-v1':'short_breakout','crew-short-engulfing-v1':'short_engulfing','crew-short-pullback-v1':'short_pullback','turtle-style-long-55-20-v1':'legend_turtle','vcp-inspired-long-3-stage-v1':'legend_vcp'});
const PUBLIC_ACTORS=new Set(['dot-replay','emp-operations','emp-development','emp-design','ai-trend','ai-pullback','sh_rebound','sh_breakout','sh_engulfing','sh_pullback','lg_turtle','lg_vcp']);
const ROLES=['ai_crew','employee','dot_sim'];
const SHA_HEX = /^[a-f0-9]{64}$/;
const enc = new TextEncoder();
const dec = new TextDecoder('utf-8',{fatal:true});
const MAX_ARTIFACT_BYTES = 16 * 1024 * 1024;
const bad = reason => { throw new TypeError(reason); };
const hex = bytes => [...bytes].map(n => n.toString(16).padStart(2,'0')).join('');
async function hashBytes(bytes) {
  return new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
}
async function stableUuid(domain, ...keys) {
  const b = (await hashBytes(enc.encode(JSON.stringify([domain, ...keys])))).slice(0, 16);
  // Content-derived UUIDv8; domain separation is explicit.
  b[6] = (b[6] & 15) | 128; b[8] = (b[8] & 63) | 128;
  return hex(b).replace(/^(........)(....)(....)(....)(............)$/,'$1-$2-$3-$4-$5');
}
function sessionDate(value, timestamp) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) bad('market_session_date_missing');
  const midnight = Date.parse(value + 'T00:00:00.000Z');
  if (!Number.isFinite(midnight) || new Date(midnight).toISOString().slice(0,10) !== value ||
      Math.abs(midnight - Date.parse(timestamp.slice(0,10) + 'T00:00:00.000Z')) > 86400000) bad('market_session_date_invalid');
  return value;
}
function pnlOf(source) {
  if (source.realizedPnlMicrosUsd === undefined || source.realizedPnlMicrosUsd === null) return null;
  if (source.side !== 'sell' || !Number.isSafeInteger(source.realizedPnlMicrosUsd)) bad('invalid_realized_pnl');
  return source.realizedPnlMicrosUsd / 1e6;
}

/** No web route here. Provided dependencies must be trusted server bindings. 
 * authorizeAdmin must verify the server-validated Supabase user and its allowlisted
 * PRIVILEGED app_metadata/UID (never user_metadata, PIN or an input object).
 * loadPrivateArtifact returns { bytes:Uint8Array, manifest } from write-protected storage.
 * manifest.artifactSha256 and publicBoardApproved must be persisted independently of the raw runtime request.
 */
export function makeBoardImporter({ authorizeAdmin, loadPrivateArtifact, appendBatch, includeContext=false }) {
  if ([authorizeAdmin, loadPrivateArtifact, appendBatch].some(x => typeof x !== 'function')) bad('missing_trusted_dependencies');
  return async function importByRunId(request, requestAuth) {
    // A browser can send only the opaque ID; no quote, balances, records, or role fields.
    if (!request || typeof request !== 'object' || Array.isArray(request) ||
        Object.keys(request).length !== 1 || !Object.hasOwn(request,'runId') ||
        typeof request.runId !== 'string' || !RUN_KEY.test(request.runId)) bad('invalid_import_request');
    if (await authorizeAdmin(requestAuth) !== true) bad('not_authorized');
    const {bytes, manifest} = (await loadPrivateArtifact(request.runId)) ?? {};
    if (manifest?.publicBoardApproved !== true || manifest.verifiedMarketRun !== true ||
        manifest.runId !== request.runId || !SHA_HEX.test(manifest.artifactSha256 ?? '') ||
        !(bytes instanceof Uint8Array) || !bytes.byteLength || bytes.byteLength > MAX_ARTIFACT_BYTES)
      bad('verified_artifact_unavailable');
    const digest = hex(await hashBytes(bytes));
    if (digest !== manifest.artifactSha256) bad('artifact_digest_mismatch');
    const input = JSON.parse(dec.decode(bytes));
    const mapped = mapVerifiedAiHistoricalFills(input, manifest);
    const teamContext=new Map((manifest.teams??[]).map(t=>[t.id,t]));
    const originals = new Map(input.fills.map(fill => [fill.executionId, fill]));
    const runId = await stableUuid('ckq.ai-team-historical.run.v1', manifest.source, request.runId);
    const rows = await Promise.all(mapped.map(async fill => {
      const raw = originals.get(fill.execution_id);
      if (fill.symbol.length > 15) bad('ticker_outside_board_schema');
      const team=teamContext.get(raw.teamId);
      let projection={role:'ai_crew'};
      if(includeContext){
        if(!team||!ROLES.includes(team.role??'ai_crew')||
           !Object.hasOwn(PUBLIC_CATEGORY,team.strategyVersion))bad('unverified_public_context');
        projection={role:team.role??'ai_crew',strategy_category:PUBLIC_CATEGORY[team.strategyVersion]};
        if(PUBLIC_ACTORS.has(team.id))projection.actor_code=team.id;
      }
      return {
        id: await stableUuid('ckq.ai-team-historical.execution.v1', runId, fill.execution_id),
        run_id: runId, source_hash: digest,
        market_date: sessionDate(raw.marketDate, fill.executed_at),
        origin:'room_paper', mode:'room_replay', ...projection, currency:'USD',
        ticker:fill.symbol, side:fill.side, units:fill.quantity_micros/1e6,
        price:fill.price_micros_usd/1e6, fee:fill.fee_micros_usd/1e6, realized_pnl:pnlOf(raw)
      };
    }));
    const receipt = await appendBatch({p_run:runId,p_hash:digest,p_rows:rows});
    if (!receipt || !Number.isSafeInteger(receipt.inserted) || receipt.inserted < 0 ||
        receipt.inserted > rows.length) bad('invalid_append_receipt');
    // No internal run, actor, digest, market provenance, or fill identifiers returned.
    return {recordCount:rows.length, inserted:receipt.inserted};
  };
}
