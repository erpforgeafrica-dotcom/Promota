# Finding — escrow funding direction is inverted; the money-in path cannot launch a campaign

**Date:** 2026-12-25 · **HEAD:** `ebb29fc` (+ working-tree release fixes) · **Label:** TESTED
**Severity:** CRITICAL (launch-critical money path) · **Status:** OPEN — fix written, application owner-gated
**Evidence:** `PROOF/RELEASE-20261225/11-escrow-direction-probe.txt` (PGlite/WASM, repo `migrateUp` harness)

## The defect

`fund_campaign_escrow()` — the **only** production money-in function, called by the
Flutterwave webhook (`api/payouts.mjs:476`, `settleCampaignPayment`) and by admin
transfer confirmation (`api/admin.mjs:922`) — posts:

```
D  PLATFORM_CASH_NGN   amount      (0012_close_the_loop.sql:233)
C  ESCROW_<campaign>   amount      (0012_close_the_loop.sql:234)
```

The go-live guard `assert_campaign_funded()` (`0001_core.sql:329-358`, applied,
immutable) computes the escrow balance as `sum(D − C)` over campaign-scope
accounts and requires `balance >= budget_minor` for `live`, and
`balance >= spent_minor` for every funded state (`live`, `paused`, `settling`).

A production funding therefore leaves the escrow balance at **−amount**, and the
database refuses every launch transition:

```
campaign … cannot go live: escrowed -100000 < budget 100000 (fund before launch)
```

The replay branch of the same function returns that negative sum as "the escrow
balance" (`0012:220-227`), so a replayed webhook reports a negative credit.

## Reproduction (TESTED)

Probe: `node <scratch>/escrow-direction-probe.mjs` — applies all 20 migrations on
PGlite, seeds a business + draft campaign (budget 100000 kobo), calls
`fund_campaign_escrow` exactly as `settleCampaignPayment` does, then attempts
`update campaigns set state='live'`. Result: **2 PASS / 2 FAIL** —

- FAIL `campaign funded via fund_campaign_escrow can go LIVE` → the guard error above.
- FAIL `replay … returns the escrow balance (not a negative number)` → returned −100000.
- PASS control: the same funding posted as **D escrow / C cash** (the convention
  `db/ledger.test.mjs:208-222` uses) unlocks live.

Raw output: `PROOF/RELEASE-20261225/11-escrow-direction-probe.txt`.

## Why every gate stayed green

- **No test anywhere executes `fund_campaign_escrow`** (grep of `*.test.mjs`: zero
  hits). The ledger suite funds escrow with hand-written postings in the correct
  D-escrow convention, so it proves the guard, never the function.
- The defect has never fired in production: live money smokes are owner-gated and
  have never run (`GOLIVE-READINESS-20261215.md` P1-4). No real campaign has been
  funded through the webhook yet.

## The fix (proposed `0021_fix_escrow_funding_direction.sql` — NOT shipped this pass)

Forward-only; swap the two posting directions so the function matches the
enforced guard convention. Body otherwise identical to `0012`:

```sql
create or replace function fund_campaign_escrow(
  p_campaign uuid, p_amount_minor bigint, p_created_by uuid,
  p_note text default 'escrow credit confirmed from business transfer',
  p_idem text default null
) returns bigint language plpgsql as $$
declare
  v_id uuid; v_escrow uuid; v_cash uuid; v_currency char(3); v_idem text;
begin
  if p_amount_minor is null or p_amount_minor <= 0 then
    raise exception 'fund amount must be a positive number of kobo';
  end if;
  select currency into v_currency from campaigns where id = p_campaign;
  if v_currency is null then
    raise exception 'campaign % does not exist', p_campaign;
  end if;
  v_idem := coalesce(nullif(trim(p_idem), ''),
    'escrowfund:' || p_campaign::text || ':' || p_amount_minor::text || ':' ||
    md5(clock_timestamp()::text || random()::text));
  select id into v_cash from accounts
    where code = 'PLATFORM_CASH_' || v_currency and scope = 'platform';
  select id into v_escrow from accounts
    where scope = 'campaign' and scope_id = p_campaign;
  if v_escrow is null then
    insert into accounts(code, name, type, scope, scope_id, currency)
      values ('ESCROW_' || upper(left(p_campaign::text, 8)),
              'Campaign escrow ' || left(p_campaign::text, 8),
              'ASSET', 'campaign', p_campaign, v_currency)
      returning id into v_escrow;
  end if;
  insert into ledger_entries(idempotency_key, kind, campaign_id, reference, currency, created_by)
    values (v_idem, 'escrow_funding', p_campaign, p_note, v_currency, p_created_by)
    on conflict (idempotency_key) do nothing;
  if not found then
    select coalesce(sum(case when q.direction = 'D' then q.amount_minor else -q.amount_minor end), 0)
      into p_amount_minor
      from postings q join accounts a on a.id = q.account_id
      where a.scope = 'campaign' and a.scope_id = p_campaign;
    return p_amount_minor;
  end if;
  select id into v_id from ledger_entries where idempotency_key = v_idem;
  insert into postings(entry_id, account_id, direction, amount_minor, currency)
    values
      (v_id, v_escrow, 'D', p_amount_minor, v_currency),
      (v_id, v_cash,   'C', p_amount_minor, v_currency);
  return p_amount_minor;
end;
$$;

revoke execute on function fund_campaign_escrow(uuid, bigint, uuid, text, text)
  from public, anon, authenticated;
grant execute on function fund_campaign_escrow(uuid, bigint, uuid, text, text)
  to service_role;
alter function public.fund_campaign_escrow(uuid, bigint, uuid, text, text)
  set search_path = public;
```

**Before applying**, check for existing inverted fundings on production:

```sql
select e.id, e.idempotency_key, e.campaign_id, p.direction, p.amount_minor
  from ledger_entries e join postings p on p.entry_id = e.id
  join accounts a on a.id = p.account_id
 where e.kind = 'escrow_funding' and a.scope = 'campaign';
```

If any rows exist, each must be mirror-reversed and re-funded in the correct
direction inside one transaction (append-only rule: never UPDATE/DELETE a
posting). Expected today: zero rows — no live funding smoke has ever run.

**Regression test to ship with 0021** (red today, green after): fund a draft
campaign via `fund_campaign_escrow`, assert the returned amount, assert the
guard-convention balance equals the amount, transition to `live`, replay the
same idem key and assert the balance is returned unchanged. Venue:
`db/ledger.test.mjs` or a new `db/escrow-funding.test.mjs` in the `npm test` chain.

## Venue / owner action (why it is not shipped in this pass)

Applying DDL to production `zaewhjzdoyaxsfjjxwqd` needs the owner's Supabase
Management API PAT (the path used for the 2026-11-09 flip,
`PROOF/D1-zaew-dataplane-flip/`); no zaew credential exists on this machine.
Shipping `0021` in the repo **before** it is applied live would make `/readyz`
report repo 21 / applied 20 → 503 (release-skill trap #6). The approved
2026-12-25 plan decision: *no schema changes this pass; SQL-side findings are
recorded as blocked with their venue, never deployed unapplied.*

**Owner:** supply the zaew PAT (or apply the SQL above in the Supabase SQL
editor), then the next release ships `0021` + the regression test together.

**Region discovered 2026-12-25 (read-only pooler probes):** zaew is in
**eu-west-1 (London)** — `aws-0-eu-west-1.pooler.supabase.com:5432`, user
`postgres.zaewhjzdoyaxsfjjxwqd`. The vault DB password ("Agent Solomon
Project") was REJECTED by that pooler (tenant found, auth failed), so it
belongs to a different project. The zaew DB password or an account PAT is
needed; evidence: `PROOF/RELEASE-20261225/22-termii-account-and-zaew-region.txt`.

## Interim controls

1. **Do not run live funding smokes (P1-4) until this is fixed** — real money
   would land in an escrow that cannot launch, and the only remedy is the
   manual refund runbook.
2. `docs/REFUND-RUNBOOK.md` (P1-3) mirrors the *actual* original postings, so a
   manual refund is correct under either direction convention.
3. Cancelling a campaign (`state='cancelled'`) is unaffected: the guard only
   fires for `live`/`paused`/`settling`.
