# DEPLOYED_STATE.md — Canonical deployment identity & state triage

**Date:** 2026-12-15
**Purpose:** Single source of truth for repository identity, deployed target and
verified state. Historical proofs live under `PROOF/` and `audit/`; never quote
an old proof as current without re-running the check.

---

## Repository Identity

| Aspect | Value | Status |
|---|---|---|
| **Local repo name** | `owoworks` | Directory name |
| **Git remote (origin)** | `https://github.com/erpforgeafrica-dotcom/Promota.git` | **Canonical remote** |
| **Brand name** | `Promota` | Product brand |
| **GitHub repo (deployed)** | `erpforgeafrica-dotcom/Promota` | Hostinger build source |
| **Branch** | `main` | Default; Hostinger builds from `main` |

---

## Deployed State (Hostinger — promota.click)

Full app (`server.mjs` + `api/` + `apps/web/` + `providers/` + `db/migrations/`)
runs on Hostinger managed Node.js. Procedure: `docs/DEPLOY-HOSTINGER.md`.
Deploy script: `scripts/deploy-hostinger.mjs` (token file on the owner machine:
`C:\Users\pc\HOSTINGER API KEY.txt` or `HOSTINGER_KEY_FILE`; path only).

| Aspect | Value | Verified |
|---|---|---|
| **Domain** | `https://promota.click` | Live |
| **Hosting account** | `u515553672` | Hostinger API |
| **Runtime** | Node 22, `app_type: other`, root `.`, entry `server.mjs`, git source `erpforgeafrica-dotcom/Promota@main` | Build settings via API |
| **Env** | Allow-list from local `.env` pushed by `deploy-hostinger.mjs` (`CORE`) | Script `putEnv()` |
| **Health** | `GET /healthz` → `{ ok, config, auth, providers }` | see verification below |
| **Readiness** | `GET /readyz` → `{ ready, checks: { supabase, flags, migrations } }` | see verification below |
| **Git GitHub App** | installation `01a16c1d-7a43-70fc-a943-10885016dd9e` active | Hostinger API |
| **Live verify** | `node scripts/verifyLive.mjs https://promota.click` | sees verification below |

### Latest verification

**2026-12-27:** commit `41853f9` auto-built from `main`; live `app.js` carries the
`selectLane` null-guard and live legal pages serve `@promota.click` contact mail.
`verifyLive` 19/0 ALL HOLD, `npm run site` 228/0, `/readyz` 20/20 ready:true.
Full live-UI click/form/workflow proof: `PROOF/CONCLUDE-20261227/CONCLUSION.md`.
Escrow fix `0021` prepared but NOT deployed (apply owner-gated; see CONCLUSION §2).

Recorded in `STATUS.md` and the dated sections there; raw captures live in
`PROOF/` and `audit/`. The 2026-12-15 remediation (commit `2b49ed0`,
auto-built from `main`) recorded `verifyLive` PASS 19 / FAIL 0, live HSTS,
`/robots.txt` and `/sitemap.xml` 200, and a live Edge sign-in request reaching
`POST /api/auth/otp/request` (HTTP 502, Termii `Country Inactive`). Raw
captures: `PROOF/GOLIVE-REMEDIATION-20261215/`. Re-run the live checks before
quoting any number as current.

---

## Supabase Project (production)

| Aspect | Value | Verified |
|---|---|---|
| **Project ID** | `zaewhjzdoyaxsfjjxwqd` | Production data plane (flipped 2026-11-09) |
| **Migrations Applied** | `0001`–`0020` (20 total) | `/readyz` + Management API ledger (`PROOF/D1-zaew-dataplane-flip/`) |
| **Lead Capture** | `submit_lead` RPC proven live | `PROOF/` + live verify |
| **RLS** | Policies live in Postgres; local PGlite tests mark superuser-bypass cases `UNVERIFIED` with the live venue named | `npm run db:live` (needs service credential) |

Historical project `ykyvmgdruterzrmltquz` appears only in archived proofs from
the pre-flip period; it is not the production database.

---

## Gates

Run the gates for current counts — never quote a stale table as current:

```powershell
npm test
npm run site
node scripts/checkImage.mjs
node scripts/predeploy-check.js
node scripts/verifyLive.mjs https://promota.click
```

`predeploy-check.js` fails closed: missing env names, missing database service
credential or unreachable database, migration parity mismatch, or a changed CSP
snapshot are all failures.

---

## Open Owner Actions / External Dependencies

| # | Item | Status | Notes |
|---|---|---|---|
| 1 | SMS/OTP provider credential and Nigeria delivery | OPEN | Sign-in is phone OTP; without a working BulkSMS/Termii credential for Nigeria, `/api/auth/otp/request` returns 502 and no session is created. |
| 2 | Flutterwave merchant approval + live transfer proof | OPEN | Payout account storage/encryption exists; live cash payout must be proven provider-confirmed. |
| 3 | Data-bundle provider credentials (Twenty5 / VTU) | PARTIAL | Failover chain exists; live fulfilment requires configured provider credentials and confirmation. |
| 4 | Legal / regulatory (trademark, CAC, NDPA, SEC position) | UNVERIFIED | Owner/legal sign-off required before public launch. |
| 5 | Hostinger API token on the deploy machine | MACHINE-SPECIFIC | `scripts/deploy-hostinger.mjs` needs the token file path above (or `HOSTINGER_KEY_FILE`); never commit or print it. |

---

## Release gates

| Gate | Status | Evidence |
|---|---|---|
| **G-001: RLS verification** | historical proof (staging); live venue named in test suites | `db/*.test.mjs`, `db/live.proof.mjs` |
| **G-003: Integration tests** | holds locally | `npm test` |
| **G-004: CI configuration** | workflow present in `.github/workflows/test.yml`; run health to be checked with `gh run view` | workflow file |
| **GH-1: Oracle fix** | closed | `0007` migration + tests |

**Verdict:** maintained per release through `promota-release-gate`; see
`STATUS.md` and the latest audit for the current per-surface posture.
