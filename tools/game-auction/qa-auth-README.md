# Signed-session antique QA (not a production rollout)

Verify the real staged auction bid and antique-store reveal/purchase procedures against the same replay account after reserve/finalize. The disposable test gateway verifies HS256 using a random per-run key and passes signed claims to SQL. It is not a deployment substitute for Supabase Auth/PostgREST: no hosted project, gateway, real user, or production wallet is involved.

Run from the repo with Node 22+ and `@electric-sql/pglite` available:

```sh
git show c971b56e376df1bf331ef650c439c39b74817784:tools/game-wallet/pilot.sql >/tmp/ckq-wallet-pilot.sql
CKQ_WALLET_PILOT_SQL=/tmp/ckq-wallet-pilot.sql node tools/game-auction/qa-auth.test.mjs
```

The gate tightens only the existing bidder, store reveal and store buy procedures in this disposable database. Other actions, including exhibit, settlement UI and any real lot, are outside this test. Before rollout: provision approved account bindings using verifiable real sessions in an isolated hosted environment, preserve public and AI procedure grants, and repeat request, receipt, balance and inventory checks through actual PostgREST. Never infer bindings from nickname, browser wallet IDs, or ranking rows.