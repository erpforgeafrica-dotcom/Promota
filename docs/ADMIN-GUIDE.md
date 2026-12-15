# Promota — Admin / Operator Guide

Operator runbook for Promota. **Never paste secret values into this file, into
logs, or into chat — names only.**

---

## 1. Identity

| Item | Value |
|---|---|
| Git repo (canonical) | `https://github.com/erpforgeafrica-dotcom/Promota` |
| Branch | `main` (Hostinger builds from GitHub `main`) |
| Live URL (current deploy) | `https://promota.click` — Hostinger managed Node.js, hosting account `u515553672` |
| Deploy tooling | `scripts/deploy-hostinger.mjs`; procedure `docs/DEPLOY-HOSTINGER.md` |
| Supabase project (production) | `zaewhjzdoyaxsfjjxwqd` |
| Local image contract | `Dockerfile` (node:22-alpine, no `npm install`), guarded by `scripts/checkImage.mjs` |

Historical audit and proof files under `audit/` and `PROOF/` are records of
past deployments and reviews. Read `STATUS.md` and run the live checks before
quoting any number as current.

---

## 2. Environment variables (names only)

Hostinger build env is set by `node scripts/deploy-hostinger.mjs deploy` (or
`env`), which pushes the allow-list from the gitignored local `.env`. Values
are never printed or committed. `.env` missing a required key aborts `putEnv()`
before any build starts.

Required: `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SESSION_SECRET`,
`PAYOUT_ENCRYPTION_KEY`, and one of `SUPABASE_SECRET_KEY` /
`SUPABASE_SERVICE_ROLE_KEY`.

| Variable | Required for | Notes |
|---|---|---|
| `SUPABASE_URL` | site config + API | injected into `/config.js` (public) |
| `SUPABASE_ANON_KEY` | site config (public) | publishable key only |
| `SUPABASE_SECRET_KEY` / `SUPABASE_SERVICE_ROLE_KEY` | **server API** | trusted path; never exposed to the browser |
| `SESSION_SECRET` | API sessions | signs session tokens; rotation logs users out |
| `SESSION_TTL_HOURS` | optional | default 12 |
| `PAYOUT_ENCRYPTION_KEY` | payout accounts | 64 hex chars or base64 of 32 bytes; without it the key derives from `SESSION_SECRET` and the API refuses to store an account when neither is usable |
| `BULKSMS_API_TOKEN` / `BULKSMS_API_KEY` | SMS/OTP (default provider) | BulkSMS Nigeria; no token means OTP cannot send |
| `BULKSMS_SENDER_ID` | optional | capped at 11 characters (default `Promota`) |
| `BULKSMS_SANDBOX` | optional | `1` uses sandbox endpoints (no real SMS); production uses `0`/unset |
| `BULKSMS_OTP_GATEWAY` | optional | default `direct-refund`; do not point at the OTP route that skips unapproved networks |
| `SMS_PROVIDER` | optional | `bulksms` (default when a token exists) or `termii` fallback |
| `OTP_SECRET` | optional | key for local OTP challenge; falls back to `SESSION_SECRET` |
| `TERMII_API_KEY` / `TERMII_SENDER_ID` | fallback SMS + carrier lookup | Termii must be active for Nigeria delivery to work |
| `FLUTTERWAVE_PUBLIC_KEY` / `FLUTTERWAVE_SECRET_KEY` / `FLUTTERWAVE_ENCRYPTION_KEY` / `FLUTTERWAVE_WEBHOOK_SECRET` / `FLUTTERWAVE_BASE_URL` | cash payouts + webhook auth | webhooks fail closed if the secret is unset |
| `TWENTY5_PUBLIC_KEY` / `TWENTY5_API_KEY` / `TWENTY5_BASE_URL` / `TWENTY5_SPEC_URL` | data bundles | first provider tried |
| `VTU_USERNAME` / `VTU_PASSWORD` / `VTU_USER_PIN` / `VTU_BASE_URL` / `VTU_AUTH_URL` | data bundles | second provider tried |
| `DATA_PROVIDER_ORDER` | optional | default `twenty5,vtung` |
| `WORKER_ENABLED` | optional | `false` disables the in-process outbox worker |
| `RATE_LIMIT_PER_MIN` | optional | default 60 per IP |
| `TRUST_PROXY_HOPS` | optional | set to `1` by deploy script when absent (Hostinger reverse proxy) |
| `PORT` / `HOST` | optional | default `8080` / `0.0.0.0` |

If code adds a new runtime env var, add it to `CORE` in
`scripts/deploy-hostinger.mjs` or Hostinger will never receive it.

Missing `SUPABASE_URL` / `SUPABASE_ANON_KEY` makes `/config.js` report the site
as not connected rather than faking success.

---

## 3. Deploy

The Hostinger API token is never in the repo. It lives on the owner machine at
`C:\Users\pc\HOSTINGER API KEY.txt` (line 1 label, line 2 secret) or at the
path in `HOSTINGER_KEY_FILE`. Never print, copy or commit it.

```powershell
npm test
npm run site
node scripts/checkImage.mjs
node scripts/predeploy-check.js
git push origin main
node scripts/deploy-hostinger.mjs status   # read-only sanity check
node scripts/deploy-hostinger.mjs deploy   # env + settings + build from GitHub main, watches to terminal
```

`deploy` applies `.env` to the Hostinger build env, sets Node 22 / `app_type:
other` / entry `server.mjs`, starts a git build pinned to the latest GitHub
`main` SHA, and polls until a terminal state. On failure it prints the build
log tail and exits non-zero. Other actions:

```powershell
node scripts/deploy-hostinger.mjs env         # re-apply .env to Hostinger build env
node scripts/deploy-hostinger.mjs restart     # restart the Node server without rebuilding
node scripts/deploy-hostinger.mjs logs <uuid> # fetch a build log
```

> **Regression guard:** `npm test` runs `scripts/checkImage.mjs`, which fails if
> the Dockerfile stops copying a top-level directory that `server.mjs` imports.
> A missing COPY is a silent boot failure, not a build error. Keep that test.

Health: `GET /healthz` → `{ ok, config, auth, providers: { supabase, termii,
flutterwave, sessions, data, smsProvider? } }` (frozen shape; never prints
variable values).

If a build or deploy fails: capture the log, fix forward with a new commit on
`main` and redeploy (or `restart` when the build was fine). Never edit deployed
files directly.

---

## 4. Database

- Migrations `0001`–`0020` under `db/migrations/` (forward-only).
- Apply locally: `npm run db:up` (PGlite scratch DB, gitignored).
- Apply remotely: `npm run db:remote` (records in the migration ledger).
- Probe: `npm run db:probe`.
- Confirm repo/live parity with `/readyz` (`checks.migrations`).
- Never edit an applied migration in place — add the next numbered migration.

Business rules live in SQL (`redeem_points`, `points_balance`, `level_for`,
`cash_unlocked`, `award_task_points`, `submit_lead`, `claim_outbox_batch`).
Keep new rules there so the PGlite suite can prove them.

---

## 5. Verify

```powershell
npm test                            # client + API + image + DB + provider suites
npm run site                        # static site integrity (encoding, a11y, assets)
node scripts/predeploy-check.js     # env names, migration parity, CSP snapshot (fails closed)
node scripts/verifyLive.mjs https://promota.click  # deployed site (headers, config, E2E lead probe when admin key present)
node api/server.smoke.mjs           # boots the real server, exercises HTTP (needs env)
node db/live.proof.mjs              # live Supabase HTTP proof (needs service credential)
```

`verifyLive.mjs` prints `SKIP` for the write probe when no admin key is present
and writes nothing; never report a skipped probe as passed. After a deploy,
check `/healthz`, `/readyz`, `/config.js`, then complete one real signed-in UI
path in a browser (see `.opencode/skills/promota-ui-verify/SKILL.md`).

---

## 6. Current operational notes

1. **Sign-in is phone OTP.** The landing page sign-in modal calls
   `POST /api/auth/otp/request` then `/api/auth/otp/verify`. A provider error
   (missing credential, inactive country, sandbox mismatch) fails the request
   with 502 and creates no session. Check `/healthz` `providers.smsProvider`
   and the Hostinger env before blaming the UI.
2. **Console surfaces:** `apps/web/index.html` (landing + auth + lead form),
   `dashboard.html` (promoter), `business.html` (business campaigns),
   `admin.html` (admin), `approval-queue.html` (reviewer). Auth is role-gated
   server-side; signed-out views show a gate, not console data.
3. **Data bundles** go through `providers/dataManager.mjs` (twenty5 → vtung →
   legacy adapter). Without configured credentials a redemption fails loudly
   and stays reversible.
4. **Cash payouts** need Flutterwave merchant KYC + IP allow-list and a live
   provider-confirmed transfer. Payout account storage is encrypted
   (`providers/payoutCrypto.mjs`).
5. **Legal/regulatory:** trademark + CAC + domain clearance, NDPA posture and
   anti-MLM/SEC position need owner/legal sign-off.
6. **Proofs:** `PROOF/` captures are evidence of past checks; run the current
   commands before quoting a result. The release procedure is
   `.opencode/skills/promota-release/SKILL.md`.

---

## 7. Operator contact

Replace with the real operator email before public launch:
`operator@example.com`
