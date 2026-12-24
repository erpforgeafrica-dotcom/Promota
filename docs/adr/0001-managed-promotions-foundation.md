# ADR 0001 — Managed promotions foundation: reconcile and extend, forward-only

- **Date:** 2026-12-24
- **Status:** Accepted for the `feat/handover-managed-promotions` branch (not deployed)
- **Context:** The Promota handover asks for managed promotions, campaigns/content approval, promotion work, finance/reward lifecycle, competitions/creators, growth/draws and messaging/AI/support/governance. The existing repo already has a ledger, `profiles`, `campaigns`, `tasks`, `competitions`, `referrals`, `outbox`, `audit_log`, `flags` and `settings`.

## Decision

1. **Reconcile, do not fork.** Existing tables remain the source of truth:
   `profiles` + `auth.users` are the identity root; `tasks` is the promotion task table (extended in 0023); `accounts` / `ledger_entries` / `postings` are the ledger; `payouts`, `campaign_payments`, `payout_accounts`, `referrals`, `competitions`, `competition_entries`, `outbox`, `audit_log`, `flags` and `settings` are reused or extended.
2. **Forward-only migrations** add the new layer as `0021`–`0028`:
   - `0021_identity_access_extensions.sql` — roles/permissions, auth identities, sessions, OTP/MFA challenges, consents, notification preferences, account-link challenges, messaging identities.
   - `0022_managed_campaigns_content.sql` — campaign drafts/budgets/destinations, uploads/assets, content versions/approvals/licences, schedule slots, publications and verified evidence, metrics. Triggers require approved content before publication and reject screenshot-only/self-reported "verified" evidence.
   - `0023_promotion_work.sql` — task assignments, submissions and independent verifications. Triggers block self-verification and require a rejection reason.
   - `0024_finance_reward_lifecycle.sql` — provider connections (credential reference only), signed provider events, payment intents, reward destinations/catalogue, reward intents/attempts/redemptions, reconciliation and maker-checker approvals. Guards enforce one reward per source, no reserve overdraft, no new attempt while an outcome is unresolved, immutable attempt identity/provider/amount and method lock once fulfilment starts.
   - `0025_competitions_creators.sql` — extends competitions/entries, adds rubrics/criteria, judges/scores (conflict block), deterministic result versions, prizes (funded reserve required), creator agreements (share `in (2000,3000)` and original -> 3000), unique attributable receipts, append-only statement lines with kobo-exact rounding.
   - `0026_growth_raffles.sql` — growth profiles, XP events (idempotent), Lagos-day check-ins, daily quizzes, activity rewards, referral fields + 20/month qualified cap, own-activity loyalty policies/assessments/awards, free-only raffle draws with commitment/hash/freeze/reveal guards, free ticket grants (max 50/user/draw), freezes and results.
   - `0027_messaging_ai_support_governance.sql` — conversations/messages, channel events, notification outbox/deliveries, bot commands, assistant attachments/tool runs (allow-list check), approval requests, media jobs, model usage, moderation/risk, support tickets, policy versions, idempotency keys, background jobs and non-secret credential metadata.
   - `0028_fix_fund_campaign_escrow_direction.sql` — forward fix for `fund_campaign_escrow()`: 0012 posted D to platform cash and C to campaign escrow, leaving a funded campaign's debit-normal escrow balance negative so the launch gate could never pass. 0028 keeps the same signature/idempotency and posts D escrow / C platform cash, matching `db/ledger.test.mjs` and `assert_campaign_funded()`.
3. **Local verification is PGlite (real PostgreSQL engine).** `node scripts/migrateUp.mjs` applies all 28 production migrations cleanly; `db/managed-growth.test.mjs` exercises the new constraints/triggers (107 PASS).

## Consequences

- Applying `0021`–`0028` to the live Supabase project is **UNVERIFIED** and intentionally not performed by this branch. Migration parity/predeploy checks must be re-run before any deploy.
- PGlite runs as superuser, so RLS **policy behaviour with real JWTs** is not proven here; the suite asserts RLS is enabled and policies exist. Live RLS proof remains a separate venue (`npm run db:live`).
- `0028` changes a function body that already had a live migration `0012`; no historical migration file was edited.
