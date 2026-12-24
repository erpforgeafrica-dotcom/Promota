# AGENTS.md — Promota (repo `owoworks`)

Read this file before touching anything in this repository. It is the contract
for every agent and every human working here. It is deliberately short: the
procedures live in `.opencode/skills/`, the remits live in `.opencode/agent/`,
and this file states only what is true of the whole product.

## What Promota is

Promota is a two-sided promotion marketplace for Nigeria. Businesses fund
campaigns into escrow; promoters do real social work (post, reel, view,
comment) from their own accounts with disclosure; the platform verifies the
work and pays in mobile data first and cash as the promoter levels up.

- Brand law and voice: `docs/BRAND.md`. Tone is plain and honest — no
  marketing fluff, no claim that is not backed by a check.
- Verified state of the world: `STATUS.md`. Proof bundles: `PROOF/`.
- Current audit: `audit/SPRINT22-CURRENT-REVIEW.md`.

## Stack, as it actually is

| Layer | Reality |
|---|---|
| Runtime | Node 22, ESM (`"type": "module"`), **zero runtime dependencies** — Node built-ins only |
| API | `api/` — a hand-rolled router in `server.mjs` + `api/routes.mjs`, no framework |
| Data | PostgreSQL on Supabase, reached over PostgREST by `api/supabase.mjs` with the service-role key |
| Security | Row Level Security in Postgres; the browser holds the publishable key and is stopped by RLS |
| Frontend | `apps/web/` — vanilla JS/HTML/CSS, no build step, no framework, no bundler |
| Deploy | Hostinger managed Node.js at `https://promota.click` (`scripts/deploy-hostinger.mjs`; procedure `docs/DEPLOY-HOSTINGER.md`). `Dockerfile` (`node:22-alpine`, no `npm install`) remains the local image contract checked by `scripts/checkImage.mjs` |
| Tests | Plain `node` scripts with a hand-rolled harness. No test framework. |

## The five invariants

These are not style preferences. A change that breaks one of them is a
regression, not a style question.

1. **Never report success that did not happen.** A redemption or payout is
   fulfilled only on provider-side confirmation. A provider saying "2xx" is
   not confirmation. A webhook is not confirmation — the Flutterwave webhook
   re-verifies the transfer by id (`api/routes.mjs`, `flw.verifyTransfer`).
2. **Points are minted only by Postgres functions.** `points_balance`,
   `award_task_points_networked`, `award_views_bonus`, `qualify_referral`,
   `redeem_points`, `reverse_point_entry`. Never compute or add points in
   JavaScript.
3. **Every money/points action is idempotent and auditable.** An idempotency
   key on every money write, a `point_entries` row that is append-only, and an
   `audit_log` entry for admin and money actions. A retry must never double
   pay, and a correction is a reversal entry, never an edit.
4. **RLS is the security boundary.** JS must never bypass it with the
   service-role key for a read the browser could do itself. The service-role
   key is for writes the browser must not perform, not for convenience reads.
5. **Evidence before claims.** Every claim of "done", "fixed" or "working"
   cites a command that was run and its output. If the check could not be
   run, the state is `UNVERIFIED` with a named proof venue — never "passed".

Two operational rules carry the same weight:

- **Nothing is marked delivered that was not actually delivered**
  (`api/worker.mjs`). The outbox row goes to `delivered` only after the
  provider confirmed. `pending` is not failure; `unknown` is not success.
- **Never edit an applied migration.** `db/migrations/NNNN_*.sql` are recorded
  in `public.owoworks_schema_migrations`. Fix forward with a new numbered file.

## The test command

```powershell
npm test
```

That is the gate. It runs, in order: `apps/web/phone.test.mjs`,
`apps/web/lead.test.mjs`, `apps/web/auth.test.mjs`, `api/api.test.mjs`,
`scripts/checkImage.mjs`, `db/ledger.test.mjs`, `db/leads.test.mjs`,
`db/points.test.mjs`, `db/policy.test.mjs`, `db/redemption-integrity.test.mjs`,
`db/views-evidence.test.mjs`, `db/mutual-promotion.test.mjs`,
`db/managed-growth.test.mjs`, `providers/termii.test.mjs`,
`providers/bulksms.test.mjs`, `providers/sms.test.mjs`,
`providers/dataManager.test.mjs`, `providers/payoutCrypto.test.mjs`,
`providers/managed-providers.test.mjs`, `prototype/engine.test.mjs`,
`prototype/ui-contract.test.mjs`, `scripts/audit-ui-wiring.mjs`,
`scripts/checkDomContract.mjs` - the `db/*` suites run on real PostgreSQL
via PGlite, the two `scripts/` entries are the static wiring gates. Exit code
0 means the whole chain passed.

Other commands that matter:

| Command | What it proves |
|---|---|
| `npm run site` | Page integrity: anchors, assets, SEO basics, theme switch, a11y tokens |
| `npm run db:test` | The PGlite suites only (ledger, leads, points, policy, redemption-integrity, views-evidence, mutual-promotion, managed-growth) |
| `npm run db:up` | Applies `db/migrations` to a local PGlite database |
| `npm run prototype` | Local reference prototype at `http://127.0.0.1:8090` (loopback only, DEMO data, no providers) |
| `npm run prototype:test` | Prototype state-machine + UI contract tests (offline) |
| `npm run db:remote` | Applies migrations to the live Supabase project |
| `npm run db:probe` | Live Supabase reachability |
| `npm run db:live` | `db/live.proof.mjs` — RLS proven over HTTPS with real JWTs |
| `npm run audit:ui` | Static: every UI call has a route, and 14 launch-critical routes have a page caller |
| `npm run audit:dom` | Static: every element id a page script reaches for is shipped by that page |
| `node scripts/checkImage.mjs` | The Docker image ships everything `server.mjs` imports |
| `node scripts/verifyLive.mjs <url>` | The deployed site actually works end to end |
| `node scripts/predeploy-check.js` | Deploy gate: env names, migration parity, CSP snapshot |
| `node scripts/proof-bulksms.mjs` | Live BulkSMS proof against the **sandbox** (no real SMS, zero cost): balance, a send, an OTP round trip. Needs `BULKSMS_API_TOKEN`; `BULKSMS_SANDBOX=0` opts into production. |

`api/server.smoke.mjs` and `providers/providers.smoke.mjs` need live provider
credentials and are deliberately **not** in `npm test` so CI stays offline and
deterministic.

## SMS / OTP provider (read before touching sign-in)

Sign-in is phone OTP, so this path is launch-critical. It goes through
`providers/sms.mjs`, never a vendor adapter directly. That is not a convention:
`providers/sms.test.mjs` scans `api/`, `providers/`, `scripts/` and the repo root
and fails the build when any module imports `termii.mjs` or `bulksms.mjs`
directly (the facade, the two adapters, the per-vendor smoke/proof scripts and
the `*.test.mjs` files are exempt by design). It caught a real bypass once —
`api/worker.mjs` sent its notification SMS through Termii, so a provider switch
would have been half-applied.

| Env | Meaning |
|---|---|
| `BULKSMS_API_TOKEN` | BulkSMS Nigeria token (`BULKSMS_API_KEY` also read). Required for the default provider. |
| `BULKSMS_SANDBOX=1` | Use `/api/sandbox/v2`: no real SMS, zero cost, `sandbox_mode:true`. |
| `BULKSMS_SENDER_ID` | Sender id, capped at the documented 11 characters (default `Promota`). |
| `BULKSMS_BASE_URL` | Override for a proxy/stub; wins over the sandbox flag. |
| `BULKSMS_OTP_GATEWAY` | Defaults to `direct-refund`. Do NOT point it at the corporate/OTP route: that route silently *skips* recipients whose network is not approved, and a skipped login code is worse than a cheaper one. |
| `OTP_SECRET` | Key for the OTP challenge (falls back to `SESSION_SECRET`). |
| `SMS_PROVIDER` | `bulksms` (default when a token exists) or `termii` (explicit rollback). |

BulkSMS has **no verify endpoint**. `sendOtp` returns `pinId`, a self-contained
HMAC-SHA256 challenge over the encoded payload (nonce + expiry), the recipient
and the pin, keyed by `OTP_SECRET`/`SESSION_SECRET`; `verifyOtp` checks it
locally. No schema change is involved. Failed-attempt counting (max 5) is
in-process — exact for the single-process deploy, cleared by a restart, and a
table is the fix if Promota is ever run multi-instance.

## File layout

```
apps/web/          vanilla JS frontend: landing, lead form, dashboard, admin,
                   approval queue, legal pages (terms/privacy/refund)
api/               routes.mjs (route table), supabase.mjs (PostgREST client),
                   worker.mjs (outbox + auto-approve sweeper), readyz.mjs,
                   session.mjs, admin.mjs, promoter.mjs, business.mjs,
                   social.mjs, mining.mjs, checkin.mjs
providers/         sms.mjs (provider switch), bulksms.mjs (BulkSMS Nigeria —
                   SMS + balance + local signed-challenge OTP), termii.mjs
                   (carrier lookup, env-selectable SMS fallback),
                   flutterwave.mjs (bank transfers),
                   data.mjs + dataManager.mjs (data-bundle failover matrix),
                   twenty5.mjs, vtung.mjs, payoutCrypto.mjs
db/migrations/     forward-only 0001..0028 — the place business rules live
                   (0021-0028: managed promotions layer; see docs/MANAGED-PROMOTIONS-STATUS.md)
db/*.test.mjs      PGlite suites (ledger, leads, points, policy, redemption-integrity,
                   views-evidence, mutual-promotion, managed-growth)
prototype/         isolated zero-dependency reference SPA (DEMO only; not served by server.mjs)
scripts/           migrateUp.mjs, migrateRemote.mjs, migrations.mjs, checkImage.mjs,
                   checkSite.mjs, serve.mjs, serve-prototype.mjs, verifyLive.mjs, predeploy-check.js,
                   deploy-hostinger.mjs, audit-live.mjs, audit-ui-wiring.mjs,
                   checkDomContract.mjs
audit/             the house review format: SPRINT22-CURRENT-REVIEW.md is canonical
docs/              BRAND.md, USER-GUIDE.md, ADMIN-GUIDE.md, DEPLOY-HOSTINGER.md, REWARDS.md, LOTTERY.md
server.mjs         HTTP server: static site, /api, rate limiting, CSP headers
Dockerfile         node:22-alpine, copies apps/web + server.mjs + api + providers
                   + db/migrations, runs as USER node, EXPOSE 8080
```

## Tables that carry money and points

`point_entries` (append-only ledger of points), `redemptions` (points in,
value out), `payout_accounts` (encrypted beneficiary details),
`campaign_payments` (money in, with provider reference), `ledger_entries` /
`postings` / `accounts` (double-entry ledger), `outbox` (the event queue),
`audit_log` (append-only admin trail), `settings` (typed platform settings),
`flags` (runtime toggles such as `kati_enabled`), `profiles`, `tasks`,
`task_proofs`, `campaigns`, `referrals`, `levels`, `leads`,
`owoworks_schema_migrations`.

## House rules

1. **No invented data.** Never fabricate a row, an id, an amount, a provider
   reference, a view count, a test result or a document. If it was not
   observed, it is `UNKNOWN`.
2. **No silent failures.** A caught error that is swallowed is a bug. Either
   handle it, record it in the `audit_log` / `outbox.last_error` / a
   `failure_reason` column, or let it throw.
3. **Surgical changes.** Touch only what the task needs. No drive-by
   refactors, no reformatting, no dependency additions (the image installs
   nothing). Match the file's existing style and comment density.
4. **Never edit an applied migration.** Add the next `NNNN_*.sql`.
5. **Never commit secrets.** `.env`, `apps/web/config.js` and `*.key` are
   gitignored. The only browser-safe key is the publishable one, injected at
   runtime by `server.mjs`. Never print a key value — cite the path and the
   variable name.
6. **Business rules live in SQL.** If a rule can be enforced by a constraint,
   trigger or function in Postgres, it goes there — not in `api/*.mjs`. That
   is what lets the PGlite suites prove it without a server.
7. **New behaviour ships with a test.** Every change to behaviour lands with
   a case in the repo's own harness, and `npm test` stays green.
8. **Do not overstate.** `README.md` has a "what is actually wired today"
   section for a reason. Keep the docs honest; a stale doc is a defect.
9. **Never run a destructive git command** (`reset --hard`, `clean`, `push
   --force`) without the owner asking in this conversation.

## The agent and skill catalogue

Everything in `.opencode/` is project-scoped and belongs to this repo.

| Agent | Remit | Loaded from |
|---|---|---|
| `promota-orchestrator` | Decomposition, specialist selection, evidence gate | `.opencode/agent/promota-orchestrator.md` |
| `promota-backend-engineer` | `api/`, `providers/`, PostgREST, idempotency, outbox | `.opencode/agent/promota-backend-engineer.md` |
| `promota-frontend-engineer` | `apps/web/`, CSP-safe vanilla JS, accessibility | `.opencode/agent/promota-frontend-engineer.md` |
| `promota-db-engineer` | `db/migrations/`, RLS, grants, forward-only changes | `.opencode/agent/promota-db-engineer.md` |
| `promota-money-path-auditor` | Highest priority: false success and points-mint paths | `.opencode/agent/promota-money-path-auditor.md` |
| `promota-security-reviewer` | RLS holes, grants, filter injection, secret hygiene | `.opencode/agent/promota-security-reviewer.md` |
| `promota-test-engineer` | The repo's own harness; new behaviour ships with a test | `.opencode/agent/promota-test-engineer.md` |
| `promota-devops-engineer` | Docker image, Hostinger deploy, CI, healthz/readyz, deploy checks | `.opencode/agent/promota-devops-engineer.md` |
| `promota-release-gate` | The "done" authority; two independent passes must agree | `.opencode/agent/promota-release-gate.md` |
| `promota-docs-keeper` | Keeps README/STATUS/docs/audit true to the code | `.opencode/agent/promota-docs-keeper.md` |

| Skill | Use it when | Loaded from |
|---|---|---|
| `promota-release` | Shipping: verify → commit → push → Hostinger deploy → live check → docs | `.opencode/skills/promota-release/SKILL.md` |
| `promota-migration` | Adding a forward-only DB migration safely | `.opencode/skills/promota-migration/SKILL.md` |
| `promota-money-flow` | Touching points, redemption or payout | `.opencode/skills/promota-money-flow/SKILL.md` |
| `promota-audit` | Running a review in the house format | `.opencode/skills/promota-audit/SKILL.md` |
| `promota-ui-verify` | Verifying the live deployed UI, not just HTTP 200 | `.opencode/skills/promota-ui-verify/SKILL.md` |

| Command | What the owner runs | Loaded from |
|---|---|---|
| `/promota-ship` | The full release pipeline | `.opencode/command/promota-ship.md` |
| `/promota-audit` | Fresh audit; rewrites `audit/SPRINT22-CURRENT-REVIEW.md` | `.opencode/command/promota-audit.md` |
| `/promota-money-check` | Money-path review only | `.opencode/command/promota-money-check.md` |

The runbook that ties them together — the expert-agent loop, the escalation
path, the hard stop conditions and the open-source patterns this is based on
— is `.opencode/ORCHESTRATION.md`. Read it before running the orchestrator on
anything that touches money.
