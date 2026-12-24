# ADR 0002 — Creator revenue share, referrals, downline commissions and draws

- **Date:** 2026-12-24
- **Status:** Accepted; supersedes conflicting notes in `docs/ENHANCEMENT-PLAN-20261103.md`, `docs/RUNBOOK-ENHANCEMENT-EXECUTION.md` and historical `STATUS.md` sections.

## Decision

1. **Creator revenue share is 30% creator / 70% Promota by default.** `creator_agreements` only permits `share_bp = 3000` for `original_creator`.
2. **20% creator / 80% Promota applies only to a disclosed `commissioned_co_produced` agreement.** Any other percentage (including the older 60/40 proposal) is rejected by both the check constraint and the policy constraint.
3. **Statement lines are exact to the kobo.** `creator_share_minor = round(gross_minor * creator_bp / 10000)`, `platform_share_minor = gross_minor - creator_share_minor`; the trigger rejects any mismatch, a receipt can be booked only once per provider receipt id, and lines are append-only.
4. **No downline earnings and no multi-level commissions.**
   - Legacy ambassador per-recruit commission settings (`ambassador.referral_commission_percent_junior/_senior/_executive`) are set to `0` in `0026_growth_raffles.sql`.
   - Referrals are single-level, capped at 20 **qualified** direct referrals per referrer per Lagos month (`guard_referral_qualification()`); self-referral already blocked by `referrals_no_self`.
   - Loyalty policy rows carry `own_activity_only = true` with a check constraint; assessments do the same.
   - The 500 MB "downline data" and referral-milestone plans in the historical enhancement plan are **not implemented** and must not be built without a new owner decision and legal review.
5. **No paid raffle tickets.**
   - `raffle_ticket_grants.source_type` allows only `daily_checkin`, `verified_task`, `activated_referral`, `new_user_multiplier`, `adjustment` — there is no `purchase` option.
   - Grants are append-only and capped at 50 per user per draw; a draw must be funded/reserved before opening, its seed commitment is stored before entries, tickets are frozen with a hash before the seed is revealed, and the revealed seed must hash to the commitment (`sha256` in Postgres).
   - `flags.promotional_draws_enabled` is inserted as `false` with `{"reason":"pending legal review"}`. The prototype keeps every draw/ticket control disabled with that reason.

## Consequences

- Historical documents that say "60/40" or plan downline commissions are superseded on those points. Correction banners are added to those files; history is preserved rather than rewritten.
- Owner decisions on final referral bonus amounts, XP/loyalty values and commission terms remain **BLOCKED** pending approval; the database defaults are labelled as proposals.
- Enabling draws requires: legal review, an owner decision, and a new migration/flag flip — not a code edit in the prototype.
