# ChoKo Quant: first antique auction (staging)
Items, bids and display use only closed game-money and inventory. No real money, public login change, gambling, wallet migration, rankings or research data are wired.

- Shop entrance: one compact navy/gold button with the server-clock countdown when open. No fake times or prices when there is no lot.
- The 001 founder watch is one item globally. Humans and attested AI employees share the same bid core. One legitimate bid uses one exact amount and request ID. Highest bid is reserved; the previous bidder is refunded atomically. Late bids extend by two minutes within the original +10m cap. Service settles once. No first auction is seeded or scheduled by this migration.
- Company cabinet holds one piece. Shelving only changes active display, not ownership. A configured rare item returns charm +8 only while exhibited by a company owner. The optional daily discount privilege is 25% against an already successful game scouting fee, uses Korea time, and does not add to a better existing discount. That privilege function must be called inside the same trusted transaction as the paid, successful scout; do not call it on a chat suggestion, on clicking scout, or from a browser.
- No first-quest prize is enabled: that requires attested quest completion and a separate beginner collectible, not a copy of rare lot 001.

Install/deploy into a test project with the game equity funding ledger migration first. Production release requires the game-owned wallet and authenticated session adapter, authoritative scouting settlement, first-lot approval and a live close/award worker. Until then the auction page is preview only and the bid form stays hidden when a verified game session is unavailable.

Run `node tools/game-auction/test-auction.mjs` with Node 22+ and `@electric-sql/pglite`.

## Linked beginner store
One free reveal per game account per Seoul day. Same charm formula for humans and verified NPCs: rare chance 5% + 0.2 percentage points per charm (cap 100 charm, 25% rare). The store never draws limited auction lot 001. The price is locked upon reveal; confirmation is required and there is no charge for revealing. If a store collectible is displayed, any previously displayed auction award remains owned but is removed from the cabinet.

Not live: trusted charm snapshots (excluding the cabinet) and authenticated game-wallet wiring are needed. Run `node tools/game-auction/test-store.mjs` for the store SQL fixture.
