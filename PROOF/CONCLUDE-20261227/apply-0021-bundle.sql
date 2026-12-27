-- PRE-CHECKS (read-only)
select filename, checksum from public.owoworks_schema_migrations order by filename;
select count(*) as inverted_fundings from ledger_entries e join postings p on p.entry_id=e.id join accounts a on a.id=p.account_id where e.kind='escrow_funding' and a.scope='campaign';

-- APPLY (one transaction)
begin;
-- =====================================================================
-- 0021_fix_escrow_funding_direction.sql
--
-- CRITICAL fix (audit/FINDING-ESCROW-DIRECTION-20261225.md): 0012's
-- fund_campaign_escrow() posted D to PLATFORM_CASH and C to the campaign
-- escrow account, while assert_campaign_funded() and every ledger suite
-- treat campaign escrow as debit-normal (D = funds available). A webhook
-- funded campaign therefore held a NEGATIVE escrow balance and could never
-- go live; the replay branch returned that negative sum as the balance.
--
-- Forward-only: same signature, idempotency and return value; post D to the
-- campaign escrow account and C to platform cash. Body identical to the
-- PGlite-tested fix on feat/handover-managed-promotions (0028 there).
-- Grants from 0012 persist across CREATE OR REPLACE (service_role keeps
-- EXECUTE; anon/authenticated stay revoked).
-- =====================================================================

create or replace function fund_campaign_escrow(
  p_campaign uuid,
  p_amount_minor bigint,
  p_created_by uuid,
  p_note text default 'escrow credit confirmed from business transfer',
  p_idem text default null
) returns bigint language plpgsql as $$
declare
  v_id       uuid;
  v_escrow   uuid;
  v_cash     uuid;
  v_currency char(3);
  v_idem     text;
begin
  if p_amount_minor is null or p_amount_minor <= 0 then
    raise exception 'fund amount must be a positive number of kobo';
  end if;
  select currency into v_currency from campaigns where id = p_campaign;
  if v_currency is null then
    raise exception 'campaign % does not exist', p_campaign;
  end if;

  v_idem := coalesce(
    nullif(trim(p_idem), ''),
    'escrowfund:' || p_campaign::text || ':' || p_amount_minor::text || ':' ||
    md5(clock_timestamp()::text || random()::text));

  select id into v_cash
    from accounts where code = 'PLATFORM_CASH_' || v_currency and scope = 'platform';

  select id into v_escrow
    from accounts where scope = 'campaign' and scope_id = p_campaign;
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

  -- Lost the unique race: the exact funding already exists. Return the
  -- current escrow balance instead of posting twice.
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

revoke execute on function fund_campaign_escrow(uuid, bigint, uuid, text, text) from anon, authenticated;;
insert into public.owoworks_schema_migrations(filename, checksum, duration_ms) values ('0021_fix_escrow_funding_direction.sql', '2956f1b7eccaf7fc', 0);
commit;

-- POST-CHECKS (read-only)
select count(*) as n, max(filename) as max_file from public.owoworks_schema_migrations;
select checksum from public.owoworks_schema_migrations where filename='0021_fix_escrow_funding_direction.sql';
select pg_get_functiondef('public.fund_campaign_escrow(uuid,bigint,uuid,text,text)'::regprocedure) like '%v_escrow, ''D''%' as direction_fixed;
