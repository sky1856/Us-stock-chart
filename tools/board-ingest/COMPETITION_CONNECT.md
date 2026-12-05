# Competition replay connection: source contract and acceptance gate

No separate hosting project is required. The verified receipt goes to the existing append-only Supabase paper-trade ledger; the archive/CSV is private. The public board receives only its existing seven anonymous fields. Never publish local fixture records, research companion records labelled as actual contest fills, or records inferred from ranking totals.

## Trusted producer inputs
- Emit one immutable fill JSON and one independently approved manifest per completed run. Pin the manifest SHA-256 out of band; do not compute it from an untrusted browser's uploaded manifest and treat that hash as approval.
- Use `kind=competition_replay_v1`. The manifest binds the competition ID, the exact fill-file hash, scanner and engine hashes, period, team IDs, approved in-game aliases, actual strategy text and strategy version, market costs and expected fill count. Do not put private usernames, chats, game wallets, game rewards or access credentials in the export.
- Each trade carries the actual decision date/reason, strategy version, execution ID and trade evidence. Use the approved market replay only, next observed session's open with defined slippage, matched fee, and fee-inclusive entry cost / net realized P&L for sell fills. Rank totals are not evidence.
- Preserve the original CSV for research with the team/strategy, decision and execution details, fees and realized outcomes. The current board strategy generator can use the CSV in the browser. This helper does not expose the private file or publish fixture data.

## Operator acceptance
Use the controlled server loader and a server-authenticated caller to call `connectCompetitionBundle`. Do not attach it to the public browser or to the legacy rank simulation until that engine emits the trusted artifacts. A read-only board refresh must show the first exact verified trade once after two identical submissions. No reset is required. If the owner wants to test a new engine independently, label it as a separate research replay rather than asserting it produced the legacy ranking.

`CKQ_TEST_SCANNER=/path/to/scripts/data.js node --test tools/board-ingest/competition-source.test.mjs` runs the executable contract in a disposable database. Default tests use synthetic data; the optional scanner case validates actual recorded open prices without writing to the public environment.
