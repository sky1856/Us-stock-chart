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

## New per-trade producer (staging)
This is a new, separate historical competition-replay path. It does not publish,
read an old rank table, replace any existing team's strategy, or modify live
leaderboards. Supply a trusted server-side round roster (approved game aliases,
participant ID and engine strategy version per participant) and a scanner
snapshot whose SHA-256 was pinned independently:

```sh
node tools/board-ingest/competition-producer.mjs scripts/data.js PINNED_SHA256 TRUSTED_ROUND_JSON PRIVATE_ARCHIVE_DIR
node --test tools/board-ingest/competition-producer.test.mjs
```

The JSON requires competitionId, from, to, symbols, initialUsd, feeBps,
slippageBps, and participants [{id,alias,strategy}]. Current strategies are
trend-v1, pullback-v1, and benchmark-v1, which must be selected explicitly.
Keep publicBoardApproved unset for a dry run. Review the candidate and pin its
manifest separately before using the server-only receiver. The producer writes
one immutable directory with manifest, exact fills, and private decision history.
Existing operator authorization, roster approval and the production UI trigger
are not provided by this staging tool.

The trusted operator can run a no-write check using
`node tools/board-ingest/competition-operator.mjs check SCANNER_JS PRIVATE_RUN_DIR TRUSTED_MANIFEST_SHA256`.
After the round is approved for publication, one separate opt-in `publish`
action additionally requires the exact approved run ID and a server-only
`CKQ_BOARD_OPERATOR_KEY` secret. It writes a private CSV before publishing the
anonymous board projection. It never publishes to any other project, and it
does not change rankings, start a competition, or reset a season. Do not store
the secret in the repository or provide it to a game browser.

## Separate HQ control (staging)
The recording-only control shows only for a non-anonymous account whose
server-controlled application metadata explicitly grants
`ckq_game_competition_admin`. The verified owner sees a date/number preview
first and must confirm it before publishing. The edge route uses a pinned
scanner commit and digest, a separately measured engine digest, and a trusted
server-only round configuration. It starts disabled; do not reuse research-only
authorization or a game PIN to publish official records. Deployment and the
first real run are separate from this staging work.

## Public information and internal collection
The owner-approved internal recorded round replays three staff character slots,
two AI teammates, and Dot against the same pinned market snapshot and cost rules.
These are simulated decisions, not trades made by the people who use the game.
Guests are not a prerequisite and previously recorded guest fills are preserved.

On the shared board, every visitor can read verified prices, realized net P&L,
role, curated in-game simulation labels and the actual published strategy rules.
Only new verified runs contain strategy context; old rows are never guessed.
Private decision history remains archived; usernames, tokens, and internal IDs
are never part of the public projection. The first internal run generated 155
paper fills in the isolated test: staff 59, AI teammates 55, Dot 41. This is not
a production result until the owner explicitly publishes it.

Use `CKQ_PINNED_SCANNER=... node --test tools/board-ingest/cohort-public.test.mjs`
with the snapshot pinned by the release config and installed PGlite to verify
the actual 155-fill round and three public pages without writing to production.

## Keep the regular standings and recorded USD replay separate

The existing regular standings action maps static `HQ_SIM` aggregates into
`hq_wallets`. Its published data does not include an execution ID, position,
price, quantity, decision date, or original order for an individual fill. Its
game-economy totals must not be repackaged as USD trades. The adjacent 1/2/3/5
year recording-only controls still run their own distinct approved historical
replays and must not be counted as regular competition records.

The artifact importer now rebuilds the long-only position within each approved
team and symbol: the close must match an earlier verified buy in the same run,
using its quantity and fee-inclusive cost. Open ending positions are valid.
The first actual regular competition import still requires an authoritative
producer connected to the same round, then an isolated double-submit acceptance
test against the existing public projection before enabling production writes.

## Regular-league private fill intake
The legacy 3/6/9/12-month standings come from aggregate output. Its source
comment names a historical simulator, but the simulator and individual fill
archive are not in the public repository. Do not derive fills from those
totals or label separate historical strategies as legacy league trades.

When a server-controlled league run emits actual simulated fills, call
`intakeRegularRound` with its private artifact (`publicBoardApproved: false`),
an independently pinned manifest digest, and a separately approved server
configuration: exact round ID, date range, roster IDs, market snapshot digest,
and engine digest. Never accept those approval inputs from the game browser
or from the candidate itself. The function verifies same-team matched fills
and exact next-session pricing and returns an idempotent, private count receipt.
The existing public importer rejects the private artifact. This intake step
does not add a production route, change standings, or publish fills.
