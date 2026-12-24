# Managed Promotions — status and evidence ledger

**Branch:** `feat/handover-managed-promotions` (based on `main` @ `ebb29fc`)
**Date:** 2026-12-24
**Scope:** repository-specific implementation of the Promota managed-promotions handover. **Not merged, not pushed to `main`, not deployed.** No live Supabase project, production provider, bank, telco or social account was contacted by this work.

Evidence vocabulary: `VERIFIED` (command run and output observed), `PARTIALLY_VERIFIED`, `UNVERIFIED` (not run; venue named), `BLOCKED` (waiting on an owner/legal decision or external access), `FAILED`, `STALE` (superseded by a newer decision).

## 1. Evidence summary

| Area | State | Evidence / venue |
|---|---|---|
| Baseline on `main` (pre-branch) | `VERIFIED` | `npm ci`; `npm test` EXIT 0; `npm run site` 227 PASS / 0 FAIL |
| Migrations `0021`–`0028` apply cleanly on local PGlite (real PostgreSQL engine) | `VERIFIED` | `node scripts/migrateUp.mjs` EXIT 0, 28 migrations applied |
| New SQL constraints/triggers/RLS-enabled/grants (`0021`–`0028`) | `VERIFIED` | `node db/managed-growth.test.mjs` — **107 PASS / 0 FAIL** |
| Provider fail-closed contracts (messaging, rewards, assistant) offline | `VERIFIED` | `node providers/managed-providers.test.mjs` — **59 PASS / 0 FAIL** |
| Managed provider status endpoint (`GET /api/managed/providers/status`) + full API suite | `VERIFIED` | `node api/api.test.mjs` — 135 PASS / 0 FAIL (route list updated) |
| Prototype state-machine rules | `VERIFIED` | `node prototype/engine.test.mjs` — **113 PASS / 0 FAIL** |
| Prototype UI contract (every button wired or disabled with reason; DEMO/NOT CONFIGURED labels; escaping; CSP-safe shell) | `VERIFIED` | `node prototype/ui-contract.test.mjs` — **74 PASS / 0 FAIL** |
| Full local gate after all changes | `VERIFIED` | `npm test` EXIT 0 (all existing + new suites, audit-ui 5/0, audit-dom 2/0) |
| Existing site integrity | `VERIFIED` | `npm run site` EXIT 0 — 227 PASS / 0 FAIL |
| Prototype in a real browser (Edge via Playwright) | `VERIFIED` (local demo only) | Loopback preview: all 10 tabs render; demo flow clicked through; 0 console errors; 0 external requests; 390 px mobile scrollWidth = 390 on every tab; reload persists localStorage; Reset restores initial state |
| Prototype HTTP preview server (loopback, CSP, MIME, traversal guard) | `VERIFIED` | `scripts/serve-prototype.mjs`: `/`, `/styles.css`, `/app.mjs`, `/engine.mjs`, `/view.mjs` 200 with CSP; unknown/traversal path 404 |
| Migrations applied to live Supabase | `UNVERIFIED` | Not run by design. Venue: owner-approved non-production Supabase project via `npm run db:remote` + parity check |
| RLS policy behaviour with real JWTs on new tables | `UNVERIFIED` | PGlite runs as superuser; suites assert RLS is enabled and policies exist via catalog only. Venue: `npm run db:live` against a real project |
| Live provider delivery / payout / assistant execution (WhatsApp, Telegram, email, Opay, Moniepoint, Monnify, Flutterwave, MTN, Glo, Airtel, AI) | `UNVERIFIED` / `BLOCKED` | All adapters are `NOT CONFIGURED` without credentials and fail closed; no live call was made. Venue: sandbox credentials in a non-production environment |
| Live `npm run db:live`, Hostinger deploy, predeploy gate against live | `UNVERIFIED` | Intentionally not run; branch is not deployed |
| Existing frontend (`apps/web`) untouched by managed layer | `VERIFIED` | No files under `apps/web/`, `server.mjs` or `Dockerfile` changed; `npm test`, `npm run site`, `audit:ui`, `audit:dom` green |
| Commit / push / pull request | `VERIFIED` | Commit `a92cda5` on `feat/handover-managed-promotions` pushed to `origin`; PR opened: https://github.com/erpforgeafrica-dotcom/Promota/pull/2 (not merged, not deployed) |

## 2. What shipped in the repository

### Database (forward-only, `db/migrations/`)

- `0021_identity_access_extensions.sql` — identity/roles/permissions, auth identities, sessions, OTP/MFA challenges, consent records, notification preferences, account-link challenges, messaging identities. No raw credential/token/code columns.
- `0022_managed_campaigns_content.sql` — campaign budget lines/destinations, uploads/assets, content items/versions/approvals/licenses, schedule slots, publications, publication evidence, metric snapshots. Triggers: publication requires an approved content version; `verified` evidence cannot be screenshot-only or self-report; approval is reflected onto the version and campaign.
- `0023_promotion_work.sql` — task assignments, submissions (idempotent, public URL required), independent verifications (verifier ≠ promoter, rejection reason required).
- `0024_finance_reward_lifecycle.sql` — provider connections (credential refs only), signed provider events, payment intents, reward destinations/catalogue, reward intents, attempt immutability and state machine, redemptions, reconciliation, maker-checker approvals. Guards: one reward per eligible source, reserve overdraft refused, new attempt only from `FAILED`/pre-attempt states, method locked once fulfilment starts.
- `0025_competitions_creators.sql` — rubrics/criteria, judges (declared conflict blocks scoring), one score per entry per judge, deterministic result versions, prize reserve must be funded, creator agreements restricting `share_bp in (2000, 3000)` (original ⇒ 3000), unique provider receipt id, append-only statement lines with kobo-exact rounding and roll-up totals.
- `0026_growth_raffles.sql` — growth profiles, idempotent XP events, Lagos-day check-ins, daily quizzes, activity rewards, single-level referrals with 20/month qualified cap, own-activity-only loyalty, free-only raffle draws with commitment/freeze/reveal hash chain, ticket grants (no purchase source, ≤50/user/draw), freezes, prizes, results. Neutralises legacy ambassador commission rates to `0`; seeds proposed XP/referral settings; `flags.promotional_draws_enabled = false` with reason `pending legal review`.
- `0027_messaging_ai_support_governance.sql` — conversations/messages, channel events, notification outbox/deliveries, bot commands, assistant attachments/tool runs (allow-list check), approval requests, media jobs, model usage, moderation/risk, support tickets, policy versions, idempotency keys, background jobs, non-secret credential metadata.
- `0028_fix_fund_campaign_escrow_direction.sql` — forward fix: `fund_campaign_escrow()` previously posted the wrong direction; now posts D escrow / C platform cash, keeping signature and idempotency.

### Providers and API

- `providers/messaging.mjs` — WhatsApp/Telegram/email/push/SMS facade; fail-closed config, HMAC/secret webhook verification, `submitted` vs `delivered` distinction, no secrets in status.
- `providers/rewardAdapters.mjs` — Opay/Moniepoint/Monnify/Flutterwave/MTN/Glo/Airtel adapters; never equate 2xx with settled; ambiguous outcomes (`UNKNOWN`/`PROCESSING`) are never retried or failed over; no fallback provider.
- `providers/assistant.mjs` — allow-list mirroring the `0027` constraint, forbidden tools denied before any call, side-effect tools need maker-checker approval, execution fails closed `NOT_CONFIGURED`.
- `api/managed.mjs` + `api/routes.mjs` — secret-free `GET /api/managed/providers/status` gated to owner/admin/finance sessions.
- `.env.example` — all env names with blank values; no secrets.

### Prototype (`prototype/`, isolated from production)

- Run: `npm run prototype` → `http://127.0.0.1:8090` (loopback only, `PROTOTYPE_PORT` overrides).
- Pure state machine `engine.mjs`, pure HTML renderer `view.mjs`, thin browser glue `app.mjs`, `index.html`, `styles.css`, `favicon.svg`.
- Ten tabs: Overview, Campaigns, Content, Tasks, Rewards, Competitions, Creator, Growth & Draws, Assistant, Ops & Evidence.
- Always shows `DEMO` and `NOT CONFIGURED`; every button is wired to a handled action or disabled with a visible reason (`aria-describedby`); simulated callbacks are marked `simulated: true`; no network calls; CSP `connect-src 'none'`.

### Documentation

- `docs/adr/0001-managed-promotions-foundation.md`
- `docs/adr/0002-creator-share-and-anti-mlm.md`
- `docs/adr/0003-fail-closed-providers-and-assistant.md`
- `docs/adr/0004-evidence-and-prototype-truthfulness.md`
- `docs/TRACEABILITY-MATRIX.md`
- Correction notes added to `docs/ENHANCEMENT-PLAN-20261103.md` and `docs/RUNBOOK-ENHANCEMENT-EXECUTION.md`.
- Updated `README.md`, `STATUS.md`, `AGENTS.md` test/layout references.

## 3. Corrected business rules (supersedes older docs)

| Topic | Superseded position | Implemented position |
|---|---|---|
| Creator share | 60% creator / 40% Promota | **30% creator / 70% Promota** default (original creator content); **20% / 80%** only for a disclosed commissioned or co-produced agreement. Other percentages rejected in SQL. Rounded to nearest kobo; platform share is the remainder. |
| Referrals / downline | Ambassador downline commissions (5/8/10%) and downline data rewards from the 2026-11-03 plan | **No downline earnings, no multi-level commissions.** Single-level direct referrals only, 20 qualified/month cap; legacy commission settings set to `0`. |
| Raffles / draws | Draws and ticket mechanics | **Free entries only**; no purchase source in schema; `promotional_draws_enabled = false` pending legal review; draw controls disabled with reason. |
| Competition prizes | — | Require funded & reserved prize pool and published deterministic results; prototype prize award moves demo state only, payout provider is `NOT CONFIGURED`. |

## 4. Open / blocked items (owner decisions; proposals only)

1. Final XP values per check-in / verified task / competition entry and loyalty pool budget — seeded as **proposals** in `settings`, pending owner approval.
2. Referral bonus amount and qualification threshold — demo proposal only.
3. Commissioned / co-produced creator terms template (must be disclosed and use the 20/80 agreement type).
4. Legal review of promotional draws before flipping `promotional_draws_enabled`; paid tickets remain unsupported.
5. Provider selection and credential provisioning (sandbox first); every adapter stays `NOT CONFIGURED` until set.
6. Live Supabase migration of `0021`–`0028` + real-JWT RLS proof + predeploy parity check.
7. Real-browser verification of the existing production frontend against the new API route was not in scope and not run beyond the existing `npm test` / `npm run site` gates.
