# Explicit operator research action (staged)
This is for a separate **strategy research replay**, not a game contest, ranking
refresh or reset. It has no browser menu or automatic trigger. It never uploads
trade records given by a browser and never uses a service key. It requests the
existing server-side researcher, which independently enforces signed non-anonymous
research admin access, pinned scanner bytes, immutable private snapshot and
idempotent archive. Nothing links this operator action to the competition table.

Using Node 22+, a private operator with an independently provisioned, approved
research admin session can supply the access token over stdin, a **publishable**
API key via `CKQ_PUBLISHABLE_KEY`, and four command-line arguments:
`REQUEST_UUID 3 crew-1,crew-2 "연구 시뮬 실행"`. Never paste the token in chat,
shell history, a command-line argument, or a file kept in the repo. Keep the request
UUID stable on retry, with unchanged months and crew. The operator tool does not
grant privileges; a Supabase Auth account and deployed enabled researcher are
prerequisites. The endpoint is intentionally pinned, so it cannot be redirected
to another host. Clear the operator session when finished.

Run `node --test tools/board-ingest/run-admin-research.test.mjs` for the local test.
The current live project has not enabled this endpoint. Do not run this operator
action there until approved admin provisioning, verified pins, a test write into
the isolated research track and strict label/permissions checks are complete.
