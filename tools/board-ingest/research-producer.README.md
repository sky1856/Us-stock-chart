# Private, forward-only research replay evidence

This is a companion strategy study, **not the legacy contest**, a real transaction or a source for the public contest board. It does not touch standings, game balances, or either live service. The companion track is `companion_rule_replay_v1`.

A private operator pins the scanner commit and SHA-256 of its data file and the trusted replay engine before producing or verifying an artifact. The independent run configuration is required as well; do not accept pins or settings from a submitted artifact. Reproduction compares the entire artifact, including holds, skipped decisions, fills and realized results. The scanner data is read as data, not executed. Decisions use only information through the decision close; fills use the observed next-session open with configured fees/slippage. An absent next open is skipped; replay never manufactures a fill.

The evidence CSV says `전략연구용 모의 체결` and uses a research run ID, not a competition ID. It is private and deliberately not compatible with contest-record import. Store the raw research artifact only in the distinct research archive after verifying operator authorization; this module never calls the archive or any network service.

## Disposable acceptance

Install Node 22+ and the existing `@electric-sql/pglite` test dependency locally. Supply the checked out `scripts/data.js` from the exact scanner commit pinned in the test, then run:

```sh
CKQ_TEST_SCANNER=/path/to/pinned/scripts/data.js node --test tools/board-ingest/research-producer.test.mjs
```

Without `CKQ_TEST_SCANNER`, this acceptance is skipped, not passed. The test checks decisions and fills against the actual scanner, verifies cost calculations independently, rejects tampering and attempts to use the research format in the competition importer, and executes the real archive SQL in a disposable in-memory database. The identical replay is retained once; public research readback contains an aggregate only. This is not a deployed route, a test of the live account authorization, or authorization to reset any contest.
