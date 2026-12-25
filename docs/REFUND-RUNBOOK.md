# REFUND-RUNBOOK — manual campaign refund / cancel (P1-3)

**Date:** 2026-12-25 · **Status:** WRITTEN — **owner acceptance PENDING**
(`audit/GOLIVE-READINESS-20261215.md` P1-3 closes only when the owner accepts
this runbook or a product refund flow ships).

There is no product refund/cancel path: `refunded` (`campaign_payments.status`)
and `cancelled` (`campaigns.state`) exist as states but nothing sets them. Until
a product flow ships, this runbook is the sanctioned remedy for a business that
funded the wrong amount. It is a **manual, owner-approved, service-role**
procedure — never a browser or anon action.

## Hard rules

1. **Owner approval first.** No refund without a recorded owner decision
   (chat/ticket reference). The operator and the approver are different people
   where possible; the owner profile id goes in `created_by` / `actor_id`.
2. **Append-only ledger.** Postings and `audit_log` are immutable (triggers
   refuse UPDATE/DELETE). A refund is a **reversal entry that mirrors the
   original funding entry exactly** — never an edit, never a negative amount.
3. **Provider-confirmed money out.** The ledger reversal is posted only after
   Flutterwave confirms the refund (refund id / status from the provider, not
   from a callback body alone). The outbox rule applies: queued ≠ delivered.
   A manual bank transfer is the fallback; its bank reference is the proof.
4. **One transaction** for the ledger reversal + payment state + campaign state
   + audit row. If any statement fails, everything rolls back.
5. **Idempotency.** The reversal key is `escrowrefund:<provider_ref>` (unique).
   A re-run collides and changes nothing — never invent a second key to "retry".
6. **Known defect dependency.** `fund_campaign_escrow()` currently posts the
   funding inverted (D cash / C escrow) while the go-live guard reads D−C —
   see `audit/FINDING-ESCROW-DIRECTION-20261225.md`. Until migration 0021 is
   applied: funded campaigns cannot go live/paused/settling, and escrow balance
   queries read **negative** for webhook-funded campaigns. This runbook mirrors
   the *actual* postings, so it is correct under either convention. Cancelling
   (`state='cancelled'`) is unaffected by the guard.
7. Never print or commit secrets; SQL runs in the Supabase SQL editor (service
   role) on production `zaewhjzdoyaxsfjjxwqd`, or via the Management API with
   the owner PAT.

## Triage — pick the case

| Case | Condition | Path |
|---|---|---|
| **A — full refund** | Payment `settled`, campaign never launched or paused with `spent_minor = 0`, no task `approved`/`paid` | §A below |
| **B — partially spent** | `spent_minor > 0` or any task `approved`/`paid` | **STOP.** Liabilities must settle first (task payouts, disputes, fraud reserve). Escalate to owner + finance; points corrections only via `reverse_point_entry()`. Do not improvise a partial refund here. |
| **C — never settled** | Payment `pending`/`failed`, no escrow credit exists | No ledger move. Mark the payment `failed` (with reason), cancel the campaign (§A steps 5–6 without the reversal), audit it. |

## §A — full refund procedure

### 1. Identify the records (read-only)

```sql
-- Replace :campaign_id and :provider_ref with the real values.
select id, state, budget_minor, spent_minor, currency
  from campaigns where id = :campaign_id;

select id, provider_ref, provider_tx_id, amount_minor, settled_minor, status, paid_at
  from campaign_payments
 where campaign_id = :campaign_id order by created_at desc;

-- The funding entry/entries and their ACTUAL postings (mirror these, do not assume):
select e.id as entry_id, e.idempotency_key, e.kind, a.code, a.scope, p.direction, p.amount_minor
  from ledger_entries e
  join postings p on p.entry_id = e.id
  join accounts a on a.id = p.account_id
 where e.campaign_id = :campaign_id and e.kind = 'escrow_funding'
 order by e.created_at, a.code;

-- Tasks that would make this Case B:
select id, state from tasks
 where campaign_id = :campaign_id and state in ('approved','paid');
```

Webhook fundings carry `idempotency_key = 'escrowfund:payment:<provider_ref>'`;
admin-confirmed fundings carry the key the admin route supplied. Refund **every**
settled funding entry for the campaign, each with its own reversal.

### 2. Pre-flight checks (all must hold)

- `campaigns.state` not in (`live`) — if live, the owner pauses it first. Until
  0021 is applied the guard refuses `paused` for webhook-funded campaigns
  (negative balance); in that window go straight to `cancelled` in step 5 —
  the guard does not fire for `cancelled` — and record why in the audit row.
- `spent_minor = 0` and the task query above returns zero rows (else Case B).
- Refund amount = sum of the funding postings' `amount_minor` (kobo). It must
  equal the provider's confirmed refundable amount for the transaction.
- Owner approval reference in hand.

### 3. Money out at the provider (outside the database)

Initiate the refund in the Flutterwave dashboard (or API) against
`provider_tx_id`, for the settled amount. **Wait for provider confirmation**
and record the refund id/reference. If Flutterwave cannot refund (window
closed, KYC), the owner approves a manual bank transfer instead; record the
bank reference. No confirmation → stop here; nothing is posted.

### 4–6. One transaction: reversal + payment + campaign + audit

**Multi-payment campaigns:** repeat steps 4–5 once per settled funding entry
(each with its own `escrowrefund:<provider_ref>` key and mirrored postings);
run step 6 only once, after every reversal is in. Step 7's expect-zero escrow
balance is the check that nothing was missed.

```sql
begin;

-- 4. Reversal entry: EXACT mirror of the original funding postings.
--    Read the directions from step 1; swap each one. Amounts stay positive.
--    Example below mirrors an inverted funding (D cash / C escrow). For a
--    correct-direction funding (D escrow / C cash) swap the directions back.
insert into ledger_entries(idempotency_key, kind, campaign_id, reference, currency, created_by)
select 'escrowrefund:' || :provider_ref, 'escrow_refund', :campaign_id,
       :provider_refund_reference, e.currency, :owner_profile_id
  from ledger_entries e
 where e.idempotency_key = :original_funding_idem_key;

insert into postings(entry_id, account_id, direction, amount_minor, currency)
select e.id, p.account_id,
       case when p.direction = 'D' then 'C' else 'D' end,
       p.amount_minor, p.currency
  from ledger_entries e join postings p on p.entry_id = e.id
 where e.idempotency_key = :original_funding_idem_key;

-- 5. Payment state (settled_minor/paid_at stay as history):
update campaign_payments
   set status = 'refunded', updated_at = now()
 where provider_ref = :provider_ref and status = 'settled';

-- 6. Campaign state:
update campaigns set state = 'cancelled', updated_at = now()
 where id = :campaign_id;

-- 7. Audit row (append-only):
insert into audit_log(actor_id, actor_role, action, target_type, target_id, after_state)
values (:owner_profile_id, 'owner', 'campaign.refund', 'campaign', :campaign_id,
        jsonb_build_object('provider_ref', :provider_ref,
                           'provider_refund_reference', :provider_refund_reference,
                           'amount_minor', :refund_amount_minor,
                           'approval', :owner_approval_reference));

commit;
```

If the funding was already correct-direction and the campaign went live, the
mirror still applies unchanged — that is the point of mirroring.

### 7. Reconcile (read-only, must all hold)

```sql
-- Escrow back to zero under the guard's convention:
select coalesce(sum(case when p.direction='D' then p.amount_minor else -p.amount_minor end),0) as escrow_balance
  from postings p join accounts a on a.id = p.account_id
 where a.scope='campaign' and a.scope_id = :campaign_id;          -- expect 0

-- The reversal entry is balanced (deferred trigger already enforced this at commit):
select sum(case when direction='D' then amount_minor else -amount_minor end)
  from postings p join ledger_entries e on e.id=p.entry_id
 where e.idempotency_key = 'escrowrefund:' || :provider_ref;      -- expect 0

-- States landed:
select status from campaign_payments where provider_ref = :provider_ref;  -- refunded
select state from campaigns where id = :campaign_id;                      -- cancelled
```

Also confirm the platform cash net movement matches the provider refund, and
that `/readyz` still reports `migrations {repo:20, applied:20}` (this procedure
changes no schema).

### 8. Record and notify

- Save the raw SQL output (steps 1, 4–7) into a dated `PROOF/REFUND-<date>/`
  bundle with the owner approval reference. Never edit captured output later.
- Notify the business with the amount, the provider refund reference and the
  expected settlement window.
- If this refund was caused by the escrow-direction defect, link
  `audit/FINDING-ESCROW-DIRECTION-20261225.md` in the bundle.

## What this runbook does NOT cover

- Partial refunds / spent campaigns (Case B) — owner + finance decision, future
  product flow.
- Points reversals — `reverse_point_entry()` (0008/0014) is the only sanctioned
  points correction; a campaign refund never touches `point_entries` directly.
- Cash redemptions already paid out — those are payout disputes, not campaign
  refunds.
- Schema changes — none. A product refund flow (SQL function + API route +
  console affordance) is the durable fix and remains open under P1-3.
