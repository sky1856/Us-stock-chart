/* Staging only: the service chooses the clock, wallet and private market tape.
 * Store callbacks run in a single database transaction, with a lock shared by all
 * requests for (account, season). Never expose this service directly as an RPC.
 */
import { blindPublicSeason,blindJoin,blindTrade,blindView } from './ckq_game_replay_engine_draft.js';

export function createReplayService({store,clock=Date.now,newId=()=>crypto.randomUUID()}) {
  const fail = code => { throw Error(code); };
  const publicState = (season,run,now) => ({
    season:blindPublicSeason(season,now), play:blindView(season,run.play,now),
    settled:run.payout === null ? null : {creditCents:run.payout}
  });
  return async function handle(verifiedAccount, seasonId, request) {
    if (typeof verifiedAccount!=='string'||!verifiedAccount) fail('verified_identity_required');
    if (typeof seasonId!=='string'||!/^[a-zA-Z0-9_-]{8,64}$/.test(seasonId)) fail('invalid_season');
    const op=request?.op;
    if (!['join','view','order','settle'].includes(op)) fail('invalid_request');
    return store.transaction(verifiedAccount,seasonId,async tx=>{
      // Read server time after the row lock; callers cannot provide a timestamp.
      const now=clock(), season=await tx.getConfiguredSeason();
      if (!Number.isSafeInteger(now)||!season||season.id!==seasonId) fail('season_unavailable');
      let run=await tx.getRun();
      if (op==='join') {
        if (!run) {
          const stake=season.stakeCents;
          const play=blindJoin(season,newId(),request.alias,stake,now);
          // Atomic with the run record. Wallet id/stake never come from request.
          await tx.reserveGameCents(stake);
          run={play,receipts:{},payout:null};
          await tx.saveRun(run);
        } else if (run.play.alias!==request.alias) fail('alias_already_selected');
        return publicState(season,run,now);
      }
      if (!run) fail('run_unavailable');
      if (op==='view') return publicState(season,run,now);
      if (op==='order') {
        const id=request.orderId, day=request.day, side=request.side, qty=request.qty;
        if (typeof id!=='string'||!/^[a-f0-9-]{20,50}$/i.test(id)||!Number.isInteger(day)||day<1||day>20||
            (side!=='buy'&&side!=='sell')||!Number.isSafeInteger(qty)||qty<=0) fail('invalid_order');
        const sig=[day,side,qty].join(':');
        if (Object.hasOwn(run.receipts,id)) {
          if (run.receipts[id]!==sig) fail('order_id_conflict');
          return publicState(season,run,now);
        }
        const current=blindPublicSeason(season,now);
        if (current.ended || current.day!==day || day===20) fail('order_day_closed');
        const play=blindTrade(season,run.play,now,side,qty);
        run={...run,play,receipts:{...run.receipts,[id]:sig}};
        await tx.saveRun(run);
        return publicState(season,run,now);
      }
      const result=blindView(season,run.play,now);
      if (!result.closed || !result.outcome) fail('replay_not_finished');
      if (run.payout===null) {
        const credit=result.outcome.gameWalletCreditCents;
        if (!Number.isSafeInteger(credit)||credit<0) fail('invalid_replay_credit');
        // Wallet transaction must enforce a unique entry for this immutable run id.
        await tx.creditGameCentsOnce(run.play.account.id,credit);
        run={...run,payout:credit};
        await tx.saveRun(run);
      }
      return publicState(season,run,now);
    });
  };
}
