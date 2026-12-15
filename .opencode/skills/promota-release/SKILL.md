---
name: promota-release
description: "The end-to-end Promota release procedure on Hostinger (promota.click): local verification, release gate, migrations, commit and push to main, Hostinger build and deploy, live endpoint and live feature verification, then documentation. Use when shipping a change to the Promota repo, when asked to deploy/redeploy/restart/roll out Promota, or when asked to release."
metadata:
  project: promota
---

The release procedure for Promota on Hostinger managed Node.js at
`https://promota.click`. Follow it in order. Steps 1 to 5 are mandatory and
non-skippable; the Hostinger deploy gate in step 5 must be satisfied before any
state-changing deploy command; step 7 is what most releases skip and must not.

The gate that decides whether the release may continue is the
`promota-release-gate` agent. This skill is the procedure it sits inside.

## Step 0 — Know what you are shipping

Read `AGENTS.md`. Then read the diff you are about to release. If the diff
touches `point_entries`, `redemptions`, `payout_accounts`, `campaign_payments`,
`ledger_entries` or the outbox, the money path is in scope: load the
`promota-money-flow` skill and make sure
`promota-money-path-auditor` has reviewed it before you get here.

State in one line what is being shipped. If you cannot, you are not ready.

## Step 1 — Local verification

```powershell
npm test
npm run site
node scripts/checkImage.mjs
node scripts/predeploy-check.js
```

`npm test` must exit 0. Record the per-suite counts — they go into the
changelog and the audit:

```
phone 17/0 | lead 24/0 | API 90/0 | image 7/0 | ledger 56/0 | leads 41/0 |
points 59/0 | ... | dataManager <n>/<n>
```

The exact counts change as suites grow; record what this run printed, never a
remembered number.

If the change touches points, redemption or payout, also run:

```powershell
node db/points.test.mjs
node db/redemption-integrity.test.mjs
node db/ledger.test.mjs
```

`predeploy-check.js` reads environment variables or a local `.env`
(gitignored) and checks required env **names**, migration parity against the
Supabase database, and the CSP snapshot. It fails closed: if no database
service credential is available (`SUPABASE_SECRET_KEY` or
`SUPABASE_SERVICE_ROLE_KEY`) or the database cannot be reached, migration
parity is a FAIL, not a skip. A missing `.env` is a blocker to resolve with
the owner's local environment, never a reason to weaken the gate.

**Nothing ships with a failing suite.** A test that must be weakened to go
green is a rejected release, not a fix.

## Step 2 — The release gate

Hand the change to `promota-release-gate`. It runs two independent passes —
the specialist reviews and its own fresh verification — and returns a
signed-off checklist with commands, results and labels. Both passes must
agree. A disagreement is a NO-GO, not a discussion.

Carry its checklist forward verbatim into step 8. Do not rewrite it.

## Step 3 — Migrations, if any

A new migration must be applied **before** the new code is deployed, so the
previous release keeps working against the new schema. Migrations are
forward-only; an applied migration is never edited.

```powershell
node scripts/migrateUp.mjs     # local PGlite, applies everything
npm run db:remote              # the live Supabase project
npm run db:probe               # confirm reachability and applied state
```

Then confirm the live database and the repo agree, using the running
instance's readiness probe (`api/readyz.mjs`): `checks.migrations.ok` is true
only when the maximum applied version equals the number of migration files
the repo ships.

Do not apply a migration to the live database before the gate has passed.

## Step 4 — Commit and push

Stage only the files that belong to this change. Review the staged diff
before committing — `git status`, `git diff --staged`, `git log --oneline -10`.

- Commit message style: the repo's existing history. A short imperative
  subject line, a body that states what changed and what was verified.
- Never commit `.env`, `apps/web/config.js`, any `*.key` or `*.pem`, or a
  secret value pasted into a diff. `.gitignore` already covers these; the
  job is to make sure nothing slipped past it.
- Never use `git push --force`, `git reset --hard` or `git clean` without
  the owner asking in this conversation.
- Push to `main` and confirm the remote matches local:
  `git rev-parse HEAD` and `git rev-parse origin/main` must be equal. The
  Hostinger build reads from GitHub `erpforgeafrica-dotcom/Promota@main`, not
  from the local working tree, so an unpushed commit cannot be deployed.

## Step 5 — Hostinger deploy gate

Before **any** state-changing Hostinger command (`deploy`, `env`, `restart`):

1. The owner has asked in this conversation to deploy/redeploy/restart, or
   the session is executing the owner's `/promota-ship` release request.
2. `promota-release-gate` passed and the local gates in step 1 are green.
3. The commit is pushed to `origin/main` (step 4).
4. The Hostinger API token file exists: the owner-machine default
   `C:\Users\pc\HOSTINGER API KEY.txt` (line 2 is the secret; never print it)
   or the path in the `HOSTINGER_KEY_FILE` environment variable. If neither
   exists, stop and ask the owner for the token file or its path — never
   invent, copy or echo a token.

Read-only commands (`node scripts/deploy-hostinger.mjs status`,
`node scripts/deploy-hostinger.mjs logs <uuid>`) are fine without the gate.

The deploy target is fixed in `scripts/deploy-hostinger.mjs`: Hostinger
account `u515553672`, domain `promota.click`, entry `server.mjs`, Node 22,
app type `other`, git source `erpforgeafrica-dotcom/Promota@main`. Hostinger
also auto-builds pushes to `main`; the script is the deterministic way to force
and watch a build when no auto-build appears.

## Step 6 — Deploy and watch it come up

```powershell
node scripts/deploy-hostinger.mjs deploy
```

`deploy` does, in order:

1. `PUT …/promota.click/nodejs/builds/settings/env` — applies the env
   allow-list from the repo root `.env` (required: `SUPABASE_URL`,
   `SUPABASE_ANON_KEY`, `SESSION_SECRET`, `PAYOUT_ENCRYPTION_KEY`, and one of
   `SUPABASE_SECRET_KEY` / `SUPABASE_SERVICE_ROLE_KEY`). Keys not in the
   script's `CORE` list are not pushed — if code adds a runtime env var,
   update `CORE` in the same change.
2. `PUT …/nodejs/builds/settings` — Node 22, `app_type: other`, root `.`,
   output `.`, empty build script, entry `server.mjs`, npm.
3. `POST …/nodejs/builds` — starts a git build pinned to the current GitHub
   `main` SHA.
4. Polls `…/nodejs/builds/{uuid}` until a terminal state. On failure it
   prints the last 60 lines of the build log and exits non-zero.

Options: `--no-watch` posts the build and exits without polling;
`node scripts/deploy-hostinger.mjs logs <uuid>` fetches a build log later;
`node scripts/deploy-hostinger.mjs restart` restarts the Node server without
rebuilding; `node scripts/deploy-hostinger.mjs status` shows website, git
installation, settings, builds and env key names (never values).

Then check the deployed service, in this order:

1. `GET https://promota.click/healthz` — shape is frozen:
   `{ ok, config, auth, providers }`. It must return `ok: true`,
   `config: true` and report the providers you expect.
2. `GET https://promota.click/readyz` — `{ ready, checks: { supabase, flags,
   migrations } }`. All three checks must be `ok: true`. If
   `checks.migrations` reports `database is at migration N, repo ships M`,
   the deploy is not ready — stop and fix the migration state.
3. `GET https://promota.click/config.js` — runtime config injected from the
   Hostinger env, carrying the publishable key (never a secret).
4. `GET https://promota.click/` — strict CSP, `x-frame-options: DENY`,
   `referrer-policy: no-referrer`, `x-content-type-options: nosniff`.

If the build log shows the app exiting at boot with `ERR_MODULE_NOT_FOUND`,
a required directory or file is missing from the Hostinger checkout / entry
resolution — fix the repo, not the deployed files.

## Step 7 — The live feature check (not just HTTP 200)

A page that returns 200 is not a page that works. Load the
`promota-ui-verify` skill and prove the real path against the deployed
service: the page loads with the runtime config injected, a session can be
established, and one real feature path completes. For the lead-capture
surface the canonical proof is:

```powershell
node scripts/verifyLive.mjs https://promota.click
```

It loads the deployed site, checks `/config.js` against the Supabase project
id (`https://zaewhjzdoyaxsfjjxwqd.supabase.co`) and the security headers.
When `SUPABASE_SECRET_KEY` or `SUPABASE_SERVICE_ROLE_KEY` is present (in
process env or local `.env`), it also submits a real visitor sign-up, confirms
the row landed via the admin API and deletes it — leaving zero residue. When
no admin key is available it prints `SKIP` and writes nothing; a skipped
end-to-end probe is `UNVERIFIED`, never reported as passed.

For authenticated UI paths, use the owner test number `09067992418` in a real
browser (Playwright MCP or CDP) and verify login, dashboard, and at least one
role-specific action. Live OTP requires a working SMS provider credential in
the Hostinger env (`BULKSMS_API_TOKEN` or `TERMII_API_KEY`); if the provider
is not configured or rejects Nigeria, record the exact error and mark the OTP
path `BLOCKED` with its proof venue — do not fake a session.

**The outbox rule applies to the release itself:** nothing is marked
delivered that was not actually delivered. An outbox row reaches `delivered`
only when its handler ran to completion against the provider — not when the
event was merely queued, not when the redemption was parked as `processing`
or `failed`, and not when a provider said "2xx" without confirming. The same
rule governs this release: the deploy is not done until the live feature
check has actually run and reported its result. A deploy that was started
and not verified is `UNKNOWN`, never "shipped". A push to `main` alone is not
a deploy until a Hostinger build for that SHA is observed and the live site
serves it.

## Step 8 — Document it

Hand it to `promota-docs-keeper`:

- `CHANGELOG.md` — one entry for this change, dated, stating what changed and
  which checks passed with their counts.
- `STATUS.md` — the verified-state rows are updated with the date and the
  actual result. Anything you could not prove is `UNVERIFIED` with a named
  venue.
- `README.md` — if the "What is actually wired today" section changed, it
  changed here.
- `audit/SPRINT22-CURRENT-REVIEW.md` — only via the `promota-audit` skill.
- `PROOF/` — append the raw output of the live checks as a new bundle. Never
  edit raw output that was captured earlier.

## Step 9 — Report

Report, in this order:

1. What was released, in one line.
2. The commands you ran and their actual results — counts and exit codes.
3. The live check: what you loaded, what you did, what came back — including
   whether the E2E write probe ran or was `SKIP`/blocked.
4. The release gate's checklist and its posture (GO / NO-GO, per surface).
5. **What was not done**, and why. Limitations are recorded, not hidden. A
   limitation that is stated is a controlled risk; a limitation that is
   hidden is a defect.

## Traps this repo has actually hit

These are not hypotheticals. Each one cost a session.

1. **A tracked file referencing an untracked file breaks the build, not the
   test.** `npm test` runs against the working tree, so a local green says
   nothing about the repository. Before deploying, run
   `git ls-files --others --exclude-standard` and compare it with the paths
   `package.json`, the `Dockerfile` and CI refer to. A GitHub-sourced build
   fails where the local run passed.
2. **A push to `main` normally triggers a Hostinger build, but a push is not a
   release.** Verify a build exists for the pushed SHA (Hostinger auto-build or
   `scripts/deploy-hostinger.mjs deploy`) and that the live checks return the
   new behaviour. If a build is already running, watch it rather than racing
   it with a duplicate.
3. **The deploy script pushes only the `CORE` env allow-list from `.env`.**
   A new runtime env var absent from `CORE` will never reach Hostinger, and
   a `.env` missing the required keys aborts `putEnv()` before any build is
   started.
4. **The Hostinger token lives only on the owner machine.** If
   `C:\Users\pc\HOSTINGER API KEY.txt` (or `HOSTINGER_KEY_FILE`) is absent,
   stop and ask the owner; never print the token or paste it into a command.
5. **`verifyLive.mjs` writes production data only when it can clean up.**
   Without an admin key it skips the sign-up probe and writes nothing.
   Report that as `SKIP`/`UNVERIFIED`; never claim the E2E sign-up passed.
6. **Apply the migrations before deploying the code that needs them.** The
   readiness probe then reports `"database is at migration N, repo ships M"`
   for the short window in between. That 503 is the gate working: it names
   the exact mismatch instead of crashing on a missing column.
7. **`revoke execute on function f() from anon, authenticated` does not
   revoke.** PostgreSQL grants EXECUTE to `PUBLIC` on every new function.
   Always `from public, anon, authenticated` **and**
   `grant execute on function f() to service_role`, in the same migration.
8. **Never edit an applied migration.** `0014`–`0016` were still unapplied
   and could be corrected in place; `0008`, `0012` and `0013` were applied
   and were fixed forward in `0017`. Check `/readyz` (repo vs applied) before
   deciding which side of that line a file is on.
9. **A provider swap is not done until something scans for the old vendor.**
   The BulkSMS switch converted the adapters, the facade, the route table and
   the admin probe, and the whole suite was green — while `api/worker.mjs`
   still sent four notification SMS through `termii.sendSms`. Sign-in would
   have moved vendors and the outbox kept billing the old one, silently.
   `providers/sms.test.mjs` now fails the build on any direct vendor import,
   and `scripts/deploy-hostinger.mjs` pushes the new provider's env keys.
   Before declaring any provider swap released: grep the old vendor name
   across `.mjs`, `.js`, `.md` and `.opencode/`, and check the deploy env
   allowlist, not just the code path the tests cover.
10. **A CI run with zero steps is not a test failure.** If GitHub Actions
    reports `runner_id: 0` and an empty `steps` list, the jobs never started —
    investigate runner availability, Actions permissions and billing with
    `gh run view`, and do not "fix" tests to make the badge green.
11. **Mojibake is a content bug.** PowerShell display can mangle UTF-8, so
    verify actual file bytes with Node or `read`; `npm run site` scans the
    web assets for replacement characters and double-encoded sequences.
    Never edit an applied migration just to fix its encoding — fix web and
    doc files, leave applied SQL as recorded history.

## Rollback

If the live check fails:

1. Do not leave a broken release running. Capture the failure first:
   `node scripts/deploy-hostinger.mjs logs <uuid>` (or the tail printed by
   `deploy`) and the failing `curl` / browser output.
2. Restart the Node server (`node scripts/deploy-hostinger.mjs restart`) if
   the build was fine and only the process is wedged; otherwise fix forward
   with a new commit on `main` and rerun `node scripts/deploy-hostinger.mjs
   deploy` — a forward fix is a new change, not a rollback. Never edit
   deployed files directly.
3. If a migration caused it, roll it forward with **a new forward migration**.
   Never edit an applied one.
4. Record what happened in `CHANGELOG.md` and the audit file, including the
   failed check's output.

## Related

- `promota-migration` — adding a forward-only migration
- `promota-money-flow` — the points/redemption/payout map
- `promota-ui-verify` — proving the live UI works
- `promota-audit` — the house review format
- `docs/DEPLOY-HOSTINGER.md` — Hostinger platform facts and commands
- `.opencode/ORCHESTRATION.md` — the runbook and the hard stop conditions
