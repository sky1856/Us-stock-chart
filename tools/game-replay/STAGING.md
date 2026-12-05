# Staged game-only blind replay
This is not a public route or a live wallet integration. Do not enable a menu item from this branch.
- The service consumes the existing ten-symbol, 20-session season engine and reveals only the elapsed trading day.
- Pass the verified game-wallet account from a server authenticator, never from a client body, query string, display name or local storage.
- The store contract is intentionally injected. The production implementation must lock the account and season/run together, use one ACID transaction for reserve + creation and payout + receipt, and enforce a unique private settlement for the immutable run ID. Earlier click-to-advance SQL and legacy local wallets are NOT its adapter.
- The pure current server-side timestamp, never a client field, determines if the requested trading day is current and whether settlement is open.
- Run `node tools/game-replay/service.test.mjs` on Node 22+ (module syntax detection enabled). One simulated database transaction queue exercises concurrent joins and settlement, rollbacks and private views.
- Before opening the button, deploy to an isolated Supabase project, supply the trusted archive, bind a real test game identity, and verify actual debit/credit, refresh and one purchase with the same game-fund balance. Do not mix with research or the public paper-trade board.
