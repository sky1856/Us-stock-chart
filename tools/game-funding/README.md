# Game equity fundraising (isolated staging)

The legacy direct-equity purchase code deducts a local buyer balance and records local holdings; its notification is not a transfer. Do not attach funding to that flow. Do not derive ownership, NPC distress, available cash or staffing from public rankings, display names, chat or browser storage.

The staging SQL is an isolated game-only ledger with no records seeded. The backend that owns account identities and financial schedules must supply verified, timely snapshots from game state. The 3-day obligations field is actual compulsory salaries (team, secretary, advisor) plus scheduled loan interest. The spendable amount is game cash plus immediately withdrawable deposits. The optional day-4 reserve is the next day's verified operating expense, not the value of any asset. No stock, car, room, office, elective expenditure or real-world investment is used.

A human company representative needs both hired staff roles. The AI-only exception requires a verified 3-day shortfall greater than zero. An explicit action in a company visit must invoke the service-only presentation RPC; never create offers on a scheduled scan or use the mail/notification API. The recipient must own an active game company; guests and employees follow the same rules. Never solicit payment in chat. Offers expire after 24 hours and an issuer cannot maintain multiple pending offers.

An AI card should show operating shortfall (minimum), optional reserve (part of the recommended amount), the recommended and maximum amounts, and the displayed stake. The issuer can authorize investment above the recommended amount; maximum and stake must already be bounded by the offer. Each chosen amount uses the quoted rate, rounded down to a basis point. On accepting, the server requires both exact confirmed amount and exact confirmed stake. The same transaction debits the buyer's game cash, credits the issuing representative's game wallet and updates the equity position. No settlement on viewing, approval-only clicks or decline, no withdrawals from the buyer's deposits, no real payments. Repeating an identical acceptance returns an idempotent receipt state.

Integration blockers: verified account + wallet binding, authoritative player/NPC budget and payroll, and binding the visit card to the owner's authenticated session. A staging migration alone does not turn on the feature. Do not merge it into production without end-to-end integration and reconciliation.

Run with Node 22+ and `@electric-sql/pglite`:
`node tools/game-funding/test-funding.mjs`
