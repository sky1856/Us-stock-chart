# Searcher strategy replay archive (stage only)

This is separate from live orders, the game wallet, and the legacy HQ administrator ranking simulator. That simulator contains aggregate balances, not decisions or fills. Never import its totals here. The first collector provides reproducible rule-based trial profiles, not a claim that those profiles belong to existing game AI employees.

Run with Node 22 or later. Obtain `scripts/data.js` from the trusted pinned scanner commit and verify it against an independently recorded SHA-256. Use a fresh `simulationId` for each new execution; retry a failed upload with the same ID and same inputs. Specify inclusive trading sessions, USD stock symbols, stable pseudonymous IDs, initial USD, and explicit fee/slippage assumptions in a JSON file:
```json
{"simulationId":"2026-12-05-trial-1","from":"2026-11-02","to":"2026-12-04","symbols":["AAPL","MSFT","NVDA","QQQ"],"initialUsd":10000,"feeBps":3,"slippageBps":5,"participants":[{"id":"a","strategy":"trend-v1"},{"id":"b","strategy":"pullback-v1"},{"id":"benchmark","strategy":"benchmark-v1"}]}
```
```sh
node tools/strategy-research/collect.mjs /path/data.js /path/run.json /private/archive COMMIT TRUSTED_SHA256
node --test tools/strategy-research/collect.test.mjs
```

Keep the archive outside the public repository and Pages. Snapshots are content-addressed and stored once. A run archive keeps observed scanner open prices separate from modeled execution prices and modeled costs. Unknown values are never filled in. No same-session execution or at-window-end forced sale. Symbols in the scanner constitute an explicitly selected historical replay universe, not a reconstructed point-in-time index. Adjustments, delistings, historical liquidity and execution costs need independent validation before drawing investment conclusions.

For deployment, a server-side caller must run the collector, retain the verified raw snapshot durably by digest, and submit only the verified artifact via service role to `ckq_append_strategy_replay`. Never send service credentials to the browser or accept client-supplied fills. Trigger it only for authorized new admin runs. The board can use `ckq_latest_strategy_replay` for the latest recorded run totals; it exposes no private decisions, names, source file or detailed archive. Retries do not create a new latest run. No reset route for this archive. The migration and administrator trigger are not production-enabled here.
