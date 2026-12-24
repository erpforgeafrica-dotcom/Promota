-- =====================================================================
-- 0024_finance_reward_lifecycle.sql
--
-- Durable money/reward lifecycle on top of the existing double-entry
-- ledger (`accounts`, `ledger_entries`, `postings`), `payouts` and
-- `campaign_payments`. Adds provider records, reward intents/attempts,
-- destinations, catalogues, reconciliation and maker-checker approvals.
--
-- Hard rules enforced here:
--   * unique idempotency keys and provider references;
--   * one eligible source produces at most one reward;
--   * no attempt while the previous outcome is unresolved (no blind retry,
--     no fallback provider while UNKNOWN/PROCESSING/REQUIRES_REVIEW);
--   * no overdraft of a campaign's escrow reserve;
--   * no method change once fulfilment has started;
--   * provider connections never store raw credentials.
-- =====================================================================

create table provider_connections (
  id uuid primary key default gen_random_uuid(),
  provider text not null check (provider in
    ('flutterwave','opay','moniepoint','monnify','direct_bank','mtn','glo','airtel','bulksms','termii','whatsapp','telegram','ai_provider')),
  display_name text not null,
  status text not null default 'not_configured'
    check (status in ('not_configured','sandbox_verified','live_approved','disabled')),
  credential_ref text,                 -- reference to a secret store/env name, never the secret
  config jsonb not null default '{}'::jsonb,
  last_verified_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (provider, display_name)
);

create table provider_events (
  id uuid primary key default gen_random_uuid(),
  provider text not null,
  external_event_id text not null,
  event_type text not null,
  signature_verified boolean not null default false,
  payload_redacted jsonb not null default '{}'::jsonb,
  processing_status text not null default 'received'
    check (processing_status in ('received','processed','ignored','rejected')),
  received_at timestamptz not null default now(),
  processed_at timestamptz,
  unique (provider, external_event_id),
  constraint provider_events_processed_needs_signature
    check (not (processing_status = 'processed' and signature_verified = false))
);
create index provider_events_provider_idx on provider_events(provider, received_at desc);

create table payment_intents (
  id uuid primary key default gen_random_uuid(),
  campaign_id uuid not null references campaigns(id) on delete restrict,
  campaigner_id uuid not null references profiles(id),
  amount_minor bigint not null check (amount_minor > 0),
  currency char(3) not null default 'NGN',
  provider text not null,
  provider_ref text unique,
  idempotency_key text not null unique,
  status text not null default 'created'
    check (status in ('created','pending','requires_action','settled','failed','expired','refunded')),
  verified_at timestamptz,
  settled_at timestamptz,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint payment_intents_settled_shape
    check (status <> 'settled' or (verified_at is not null and settled_at is not null and provider_ref is not null))
);
create index payment_intents_campaign_idx on payment_intents(campaign_id, created_at desc);

create table reward_destinations (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null references profiles(id) on delete cascade,
  method text not null check (method in ('cash','airtime','data','reward_item')),
  provider text,
  destination_enc text not null,
  masked_display text not null,
  destination_hash text not null,
  verified_at timestamptz,
  created_at timestamptz not null default now(),
  revoked_at timestamptz,
  unique (profile_id, method, destination_hash)
);
create index reward_destinations_profile_idx on reward_destinations(profile_id, method);

create table provider_products (
  id uuid primary key default gen_random_uuid(),
  provider text not null,
  product_code text not null,
  kind text not null check (kind in ('cash','airtime','data','reward_item')),
  network text,
  label text not null,
  amount_minor bigint not null check (amount_minor >= 0),
  currency char(3) not null default 'NGN',
  is_active boolean not null default false,
  provider_verified boolean not null default false,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  unique (provider, product_code)
);

create table reward_catalog_items (
  code text primary key,
  label text not null,
  kind text not null check (kind in ('cash','airtime','data','reward_item')),
  value_minor bigint not null check (value_minor > 0),
  currency char(3) not null default 'NGN',
  provider text,
  is_active boolean not null default false,
  disclosure text not null,
  created_at timestamptz not null default now()
);

create table reward_intents (
  id uuid primary key default gen_random_uuid(),
  source_type text not null check (source_type in
    ('task','competition_prize','raffle_prize','loyalty_award','referral_bonus','creator_statement')),
  source_id text not null,
  profile_id uuid not null references profiles(id) on delete restrict,
  campaign_id uuid references campaigns(id) on delete restrict,
  amount_minor bigint not null check (amount_minor > 0),
  currency char(3) not null default 'NGN',
  idempotency_key text not null unique,
  state text not null default 'PENDING'
    check (state in ('PENDING','RESERVED','AWAITING_METHOD','PROCESSING','SETTLED','FAILED','UNKNOWN','REQUIRES_REVIEW','CANCELLED')),
  selected_method text check (selected_method in ('cash','airtime','data','reward_item')),
  destination_id uuid references reward_destinations(id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- One eligible source can never create two rewards.
  unique (source_type, source_id)
);
create index reward_intents_profile_idx on reward_intents(profile_id, state);
create index reward_intents_campaign_idx on reward_intents(campaign_id, state) where campaign_id is not null;

-- No campaign reserve overdraft: reserved-or-later reward intents tied to a
-- campaign can never exceed that campaign's escrow asset balance.
create or replace function guard_reward_intent_reserve() returns trigger
language plpgsql as $$
declare
  v_escrow bigint;
  v_reserved bigint;
begin
  if tg_op = 'UPDATE' then
    if old.state = 'SETTLED' and new.state <> 'SETTLED' then
      raise exception 'a SETTLED reward intent is immutable';
    end if;
    if old.selected_method is not null
       and new.selected_method is distinct from old.selected_method
       and old.state in ('PROCESSING','UNKNOWN','REQUIRES_REVIEW','SETTLED') then
      raise exception 'reward method cannot change after fulfilment has started';
    end if;
  end if;

  if new.campaign_id is not null
     and new.state in ('RESERVED','AWAITING_METHOD','PROCESSING','UNKNOWN','REQUIRES_REVIEW','SETTLED') then
    select coalesce(sum(case when p.direction = 'D' then p.amount_minor else -p.amount_minor end), 0)
      into v_escrow
      from postings p join accounts a on a.id = p.account_id
     where a.scope = 'campaign' and a.scope_id = new.campaign_id;
    select coalesce(sum(amount_minor), 0)
      into v_reserved
      from reward_intents
     where campaign_id = new.campaign_id
       and id <> new.id
       and state in ('RESERVED','AWAITING_METHOD','PROCESSING','UNKNOWN','REQUIRES_REVIEW','SETTLED');
    if v_reserved + new.amount_minor > v_escrow then
      raise exception 'campaign reserve overdraft: reserved % + new % exceeds escrow %',
        v_reserved, new.amount_minor, v_escrow;
    end if;
  end if;
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists reward_intents_guard on reward_intents;
create trigger reward_intents_guard
  before insert or update on reward_intents
  for each row execute function guard_reward_intent_reserve();

create table reward_attempts (
  id uuid primary key default gen_random_uuid(),
  reward_intent_id uuid not null references reward_intents(id) on delete restrict,
  attempt_no integer not null default 1 check (attempt_no > 0),
  idempotency_key text not null unique,
  provider text not null,
  provider_ref text,
  amount_minor bigint not null check (amount_minor > 0),
  state text not null default 'SUBMITTED'
    check (state in ('SUBMITTED','PROCESSING','SETTLED','FAILED','UNKNOWN','REQUIRES_REVIEW')),
  failure_reason text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (reward_intent_id, attempt_no)
);
create unique index reward_attempts_provider_ref_uidx
  on reward_attempts(provider, provider_ref) where provider_ref is not null;
create index reward_attempts_intent_idx on reward_attempts(reward_intent_id, attempt_no desc);

-- No blind retry and no fallback provider while the previous outcome is
-- ambiguous. Serialise on the intent row so two concurrent attempts cannot
-- both observe "no active attempt".
create or replace function guard_reward_attempt() returns trigger
language plpgsql as $$
declare
  v_intent reward_intents%rowtype;
  v_next integer;
  v_unresolved integer;
begin
  select * into v_intent from reward_intents where id = new.reward_intent_id for update;
  if not found then
    raise exception 'reward intent % does not exist', new.reward_intent_id;
  end if;
  if v_intent.state in ('PENDING','CANCELLED','SETTLED') then
    raise exception 'reward intent % cannot be attempted in state %', v_intent.id, v_intent.state;
  end if;
  if new.amount_minor <> v_intent.amount_minor then
    raise exception 'attempt amount % does not match reward intent amount %', new.amount_minor, v_intent.amount_minor;
  end if;
  select count(*) into v_unresolved from reward_attempts
   where reward_intent_id = new.reward_intent_id
     and state in ('SUBMITTED','PROCESSING','UNKNOWN','REQUIRES_REVIEW');
  if v_unresolved > 0 then
    raise exception 'cannot create a new reward attempt while the previous outcome is unresolved';
  end if;
  select coalesce(max(attempt_no), 0) + 1 into v_next
    from reward_attempts where reward_intent_id = new.reward_intent_id;
  new.attempt_no := v_next;
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists reward_attempts_guard on reward_attempts;
create trigger reward_attempts_guard
  before insert on reward_attempts
  for each row execute function guard_reward_attempt();

create or replace function apply_reward_attempt() returns trigger
language plpgsql as $$
begin
  update reward_intents
     set state = case new.state
                   when 'SUBMITTED' then 'PROCESSING'
                   when 'PROCESSING' then 'PROCESSING'
                   when 'SETTLED' then 'SETTLED'
                   when 'FAILED' then 'FAILED'
                   when 'UNKNOWN' then 'UNKNOWN'
                   when 'REQUIRES_REVIEW' then 'REQUIRES_REVIEW'
                   else state
                 end,
         updated_at = now()
   where id = new.reward_intent_id;
  return new;
end;
$$;

drop trigger if exists reward_attempts_apply on reward_attempts;
create trigger reward_attempts_apply
  after insert on reward_attempts
  for each row execute function apply_reward_attempt();

-- Attempts are append-only evidence of what was submitted; state may move
-- forward, but provider/amount/attempt number may never be edited or deleted.
create or replace function guard_reward_attempt_mutation() returns trigger
language plpgsql as $$
begin
  if tg_op = 'DELETE' then
    raise exception 'reward attempts cannot be deleted';
  end if;
  if new.provider is distinct from old.provider
     or new.amount_minor is distinct from old.amount_minor
     or new.attempt_no is distinct from old.attempt_no
     or new.reward_intent_id is distinct from old.reward_intent_id
     or new.idempotency_key is distinct from old.idempotency_key then
    raise exception 'reward attempt identity fields are immutable';
  end if;
  if old.state = 'SETTLED' and new.state is distinct from old.state then
    raise exception 'a SETTLED reward attempt is immutable';
  end if;
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists reward_attempts_immutable on reward_attempts;
create trigger reward_attempts_immutable
  before update or delete on reward_attempts
  for each row execute function guard_reward_attempt_mutation();

create or replace function sync_reward_attempt_state() returns trigger
language plpgsql as $$
begin
  update reward_intents
     set state = case new.state
                   when 'SETTLED' then 'SETTLED'
                   when 'FAILED' then 'FAILED'
                   when 'UNKNOWN' then 'UNKNOWN'
                   when 'REQUIRES_REVIEW' then 'REQUIRES_REVIEW'
                   else 'PROCESSING'
                 end,
         updated_at = now()
   where id = new.reward_intent_id;
  return new;
end;
$$;

drop trigger if exists reward_attempts_sync on reward_attempts;
create trigger reward_attempts_sync
  after update of state on reward_attempts
  for each row execute function sync_reward_attempt_state();

create table reward_redemptions (
  id uuid primary key default gen_random_uuid(),
  reward_intent_id uuid not null unique references reward_intents(id) on delete restrict,
  profile_id uuid not null references profiles(id) on delete restrict,
  method text not null check (method in ('cash','airtime','data','reward_item')),
  state text not null default 'requested'
    check (state in ('requested','processing','fulfilled','failed','unknown','requires_review','cancelled')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table reconciliation_runs (
  id uuid primary key default gen_random_uuid(),
  provider text not null,
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  status text not null default 'running' check (status in ('running','completed','failed')),
  summary jsonb not null default '{}'::jsonb
);

create table reconciliation_items (
  id uuid primary key default gen_random_uuid(),
  run_id uuid not null references reconciliation_runs(id) on delete cascade,
  provider_ref text,
  local_state text,
  provider_state text,
  resolution text not null default 'unresolved'
    check (resolution in ('matched','local_only','provider_only','mismatch','unresolved','resolved')),
  resolved_by uuid references profiles(id),
  notes text,
  created_at timestamptz not null default now(),
  unique (run_id, provider_ref)
);

create table approvals (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('high_value_payout','reward_exception','provider_change','refund','role_change')),
  entity_type text not null,
  entity_id text not null,
  requested_by uuid not null references profiles(id),
  approver_id uuid references profiles(id),
  threshold_minor bigint,
  status text not null default 'pending' check (status in ('pending','approved','rejected','expired')),
  reason text,
  created_at timestamptz not null default now(),
  decided_at timestamptz,
  constraint approvals_maker_checker check (approver_id is null or approver_id <> requested_by),
  constraint approvals_decided_shape check (status = 'pending' or (approver_id is not null and decided_at is not null))
);
create index approvals_status_idx on approvals(status, created_at);

-- Maker-checker cannot be bypassed by updating the approver later.
create or replace function guard_approval_update() returns trigger
language plpgsql as $$
begin
  if new.requested_by is distinct from old.requested_by then
    raise exception 'approval requester is immutable';
  end if;
  if new.approver_id is not null and new.approver_id = old.requested_by then
    raise exception 'requester cannot approve their own request';
  end if;
  return new;
end;
$$;

drop trigger if exists approvals_guard_update on approvals;
create trigger approvals_guard_update
  before update on approvals
  for each row execute function guard_approval_update();

-- ---------------------------------------------------------------------
-- RLS: reward/destination rows are own-read; finance tables are server-only.
-- ---------------------------------------------------------------------
alter table provider_connections enable row level security;
alter table provider_events enable row level security;
alter table payment_intents enable row level security;
alter table reward_destinations enable row level security;
alter table provider_products enable row level security;
alter table reward_catalog_items enable row level security;
alter table reward_intents enable row level security;
alter table reward_attempts enable row level security;
alter table reward_redemptions enable row level security;
alter table reconciliation_runs enable row level security;
alter table reconciliation_items enable row level security;
alter table approvals enable row level security;

create policy reward_destinations_own_read on reward_destinations
  for select to authenticated using (profile_id = auth.uid());
create policy reward_intents_own_read on reward_intents
  for select to authenticated using (profile_id = auth.uid());
create policy reward_redemptions_own_read on reward_redemptions
  for select to authenticated using (profile_id = auth.uid());
create policy payment_intents_owner_read on payment_intents
  for select to authenticated using (campaigner_id = auth.uid());
create policy reward_catalog_authenticated_read on reward_catalog_items
  for select to authenticated using (is_active = true);
create policy provider_products_authenticated_read on provider_products
  for select to authenticated using (is_active = true);

revoke all on provider_connections, provider_events, payment_intents,
  reward_destinations, provider_products, reward_catalog_items,
  reward_intents, reward_attempts, reward_redemptions,
  reconciliation_runs, reconciliation_items, approvals from anon, authenticated;
grant select on reward_destinations, reward_intents, reward_redemptions,
  payment_intents, reward_catalog_items, provider_products to authenticated;
