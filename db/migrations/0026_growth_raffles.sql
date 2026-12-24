-- =====================================================================
-- 0026_growth_raffles.sql
--
-- Daily check-ins, XP/levels, own-activity loyalty, capped single-level
-- referral qualification, and free-entry verifiable promotional draws.
--
-- Deliberately NOT present: purchased raffle tickets, downline earnings, or
-- commission on referees' earnings. Legacy ambassador commission settings
-- are neutralised to zero below; they must not be re-enabled.
-- =====================================================================

-- Lagos business-day helper (timestamptz -> date in Africa/Lagos).
create or replace function lagos_today() returns date
language sql stable as $$ select (now() at time zone 'Africa/Lagos')::date $$;

-- ---------------------------------------------------------------------
-- 1. Growth profiles, XP and check-ins
-- ---------------------------------------------------------------------
create table growth_profiles (
  profile_id uuid primary key references profiles(id) on delete cascade,
  xp_total integer not null default 0 check (xp_total >= 0),
  level integer not null default 1 check (level between 1 and 8),
  streak_days integer not null default 0 check (streak_days >= 0),
  last_checkin_day date,
  ticket_multiplier_end timestamptz,
  updated_at timestamptz not null default now()
);

create table xp_events (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null references profiles(id) on delete cascade,
  source_type text not null check (source_type in
    ('checkin','verified_task','competition_entry','activated_referral','quiz','adjustment')),
  source_id text not null,
  points integer not null check (points <> 0),
  idempotency_key text not null unique,
  memo text,
  created_at timestamptz not null default now(),
  unique (profile_id, source_type, source_id)
);
create index xp_events_profile_idx on xp_events(profile_id, created_at desc);

create table daily_checkins (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null references profiles(id) on delete cascade,
  checkin_day date not null default lagos_today(),
  checked_in_at timestamptz not null default now(),
  xp_awarded integer not null default 5 check (xp_awarded >= 0),
  ticket_awarded integer not null default 1 check (ticket_awarded >= 0),
  streak_before integer not null default 0 check (streak_before >= 0),
  unique (profile_id, checkin_day)
);
create index daily_checkins_profile_idx on daily_checkins(profile_id, checkin_day desc);

create table daily_quizzes (
  id uuid primary key default gen_random_uuid(),
  quiz_day date not null unique default lagos_today(),
  title text not null,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

create table quiz_questions (
  id uuid primary key default gen_random_uuid(),
  quiz_id uuid not null references daily_quizzes(id) on delete cascade,
  prompt text not null,
  options jsonb not null check (jsonb_typeof(options) = 'array' and jsonb_array_length(options) >= 2),
  correct_index integer not null check (correct_index >= 0),
  explanation text,
  position integer not null default 1 check (position > 0),
  unique (quiz_id, position)
);

create table quiz_attempts (
  id uuid primary key default gen_random_uuid(),
  quiz_id uuid not null references daily_quizzes(id) on delete cascade,
  profile_id uuid not null references profiles(id) on delete cascade,
  answers jsonb not null default '[]'::jsonb,
  score integer not null default 0 check (score between 0 and 100),
  passed boolean not null default false,
  idempotency_key text not null unique,
  created_at timestamptz not null default now(),
  unique (profile_id, quiz_id)
);

create table activity_rewards (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null references profiles(id) on delete cascade,
  source_type text not null check (source_type in ('checkin','verified_task','competition_entry','activated_referral','quiz')),
  source_id text not null,
  xp_awarded integer not null default 0 check (xp_awarded >= 0),
  ticket_awarded integer not null default 0 check (ticket_awarded >= 0),
  idempotency_key text not null unique,
  created_at timestamptz not null default now(),
  unique (profile_id, source_type, source_id)
);

-- ---------------------------------------------------------------------
-- 2. Extend existing referrals with risk/bonus fields and month cap
-- ---------------------------------------------------------------------
alter table referrals add column referral_code text;
alter table referrals add column risk_state text not null default 'clear'
  check (risk_state in ('clear','review','held','rejected'));
alter table referrals add column bonus_minor bigint not null default 0 check (bonus_minor >= 0);
alter table referrals add column bonus_paid_at timestamptz;
alter table referrals add column month_key text not null
  default to_char((now() at time zone 'Africa/Lagos'), 'YYYY-MM');

create index referrals_referrer_month_idx on referrals(referrer_id, month_key) where qualified_at is not null;

-- Max 20 rewarded/qualified referrals per referrer per Lagos month.
create or replace function guard_referral_qualification() returns trigger
language plpgsql as $$
declare v_count integer; v_month text;
begin
  if new.qualified_at is not null and (tg_op = 'INSERT' or old.qualified_at is null) then
    v_month := to_char((coalesce(new.qualified_at, now()) at time zone 'Africa/Lagos'), 'YYYY-MM');
    select count(*) into v_count from referrals
     where referrer_id = new.referrer_id
       and qualified_at is not null
       and id <> new.id
       and to_char((qualified_at at time zone 'Africa/Lagos'), 'YYYY-MM') = v_month;
    if v_count >= 20 then
      raise exception 'monthly qualified referral cap (20) reached for referrer %', new.referrer_id;
    end if;
    new.month_key := v_month;
  end if;
  return new;
end;
$$;

drop trigger if exists referrals_qualification_guard on referrals;
create trigger referrals_qualification_guard
  before insert or update of qualified_at on referrals
  for each row execute function guard_referral_qualification();

-- ---------------------------------------------------------------------
-- 3. Own-activity loyalty policy, assessments and awards
-- ---------------------------------------------------------------------
create table loyalty_policy_versions (
  version text primary key,
  effective_from timestamptz not null,
  tiers jsonb not null default '[]'::jsonb,
  monthly_pool_minor bigint not null default 0 check (monthly_pool_minor >= 0),
  own_activity_only boolean not null default true,
  published_at timestamptz,
  created_at timestamptz not null default now(),
  constraint loyalty_policy_own_activity check (own_activity_only = true)
);

create table loyalty_assessments (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null references profiles(id) on delete cascade,
  policy_version text not null references loyalty_policy_versions(version),
  period_key text not null,
  own_activity_xp integer not null check (own_activity_xp >= 0),
  computed_tier integer not null check (computed_tier > 0),
  own_activity_only boolean not null default true,
  created_at timestamptz not null default now(),
  unique (profile_id, policy_version, period_key),
  constraint loyalty_assessments_own_activity check (own_activity_only = true)
);

create table loyalty_awards (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null references profiles(id) on delete cascade,
  policy_version text not null references loyalty_policy_versions(version),
  period_key text not null,
  tier integer not null check (tier > 0),
  amount_minor bigint not null check (amount_minor > 0),
  currency char(3) not null default 'NGN',
  status text not null default 'reserved' check (status in ('reserved','paid','cancelled')),
  created_at timestamptz not null default now(),
  unique (profile_id, period_key)
);

-- ---------------------------------------------------------------------
-- 4. Free-entry verifiable promotional draws
-- ---------------------------------------------------------------------
create table raffle_draws (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  status text not null default 'draft'
    check (status in ('draft','funded','open','closed','frozen','drawn','published','cancelled')),
  prize_pool_minor bigint not null check (prize_pool_minor > 0),
  prize_reserve_minor bigint not null default 0 check (prize_reserve_minor >= 0),
  prize_funded_at timestamptz,
  currency char(3) not null default 'NGN',
  opens_at timestamptz,
  closes_at timestamptz,
  -- sha256(seed) hex; committed before entries are accepted.
  commitment_hash text check (commitment_hash is null or commitment_hash ~ '^[0-9a-f]{64}$'),
  revealed_seed text,
  frozen_tickets_hash text check (frozen_tickets_hash is null or frozen_tickets_hash ~ '^[0-9a-f]{64}$'),
  ticket_count integer not null default 0 check (ticket_count >= 0),
  draw_algorithm text not null default 'sha256-sort-v1',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint raffle_draws_window check (opens_at is null or closes_at is null or closes_at > opens_at),
  constraint raffle_draws_reserve_within_pool check (prize_reserve_minor <= prize_pool_minor),
  constraint raffle_draws_commitment_shape
    check (commitment_hash is null or (opens_at is not null and closes_at is not null))
);

create or replace function guard_raffle_draw() returns trigger
language plpgsql as $$
declare v_rank integer; v_old_rank integer;
begin
  if tg_op = 'INSERT' and new.status not in ('draft','funded') then
    raise exception 'a draw must be created as draft or funded, then funded before opening';
  end if;
  if tg_op = 'UPDATE' then
    v_rank := case new.status when 'draft' then 0 when 'funded' then 1 when 'open' then 2
      when 'closed' then 3 when 'frozen' then 4 when 'drawn' then 5 when 'published' then 6
      when 'cancelled' then 7 else -1 end;
    v_old_rank := case old.status when 'draft' then 0 when 'funded' then 1 when 'open' then 2
      when 'closed' then 3 when 'frozen' then 4 when 'drawn' then 5 when 'published' then 6
      when 'cancelled' then 7 else -1 end;
    if old.status <> 'cancelled' and new.status <> 'cancelled' and v_rank < v_old_rank then
      raise exception 'raffle draw status cannot move backwards (% -> %)', old.status, new.status;
    end if;
    if new.status = 'open' and old.status not in ('funded','open') then
      raise exception 'draw must be fully funded before opening';
    end if;
  end if;

  if new.status in ('funded','open','closed','frozen','drawn','published') then
    if new.prize_reserve_minor < new.prize_pool_minor or new.prize_pool_minor <= 0 then
      raise exception 'raffle draw must be fully funded before opening (reserve %, pool %)',
        new.prize_reserve_minor, new.prize_pool_minor;
    end if;
    new.prize_funded_at := coalesce(new.prize_funded_at, now());
  end if;
  if new.status in ('open','closed','frozen','drawn','published') then
    if new.commitment_hash is null or new.opens_at is null or new.closes_at is null then
      raise exception 'seed commitment and entry window must be set before opening';
    end if;
  end if;
  if new.status in ('frozen','drawn','published') then
    if new.frozen_tickets_hash is null or new.ticket_count <= 0 then
      raise exception 'frozen ticket hash and non-empty ticket set are required';
    end if;
  end if;
  if new.status in ('drawn','published') then
    if new.revealed_seed is null then
      raise exception 'revealed seed is required when drawing';
    end if;
    if encode(sha256(convert_to(new.revealed_seed, 'UTF8')), 'hex') <> new.commitment_hash then
      raise exception 'revealed seed does not match published commitment';
    end if;
  end if;
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists raffle_draws_guard on raffle_draws;
create trigger raffle_draws_guard
  before insert or update on raffle_draws
  for each row execute function guard_raffle_draw();

create table raffle_ticket_grants (
  id uuid primary key default gen_random_uuid(),
  draw_id uuid not null references raffle_draws(id) on delete cascade,
  profile_id uuid not null references profiles(id) on delete cascade,
  source_type text not null check (source_type in
    ('daily_checkin','verified_task','activated_referral','new_user_multiplier','adjustment')),
  source_id text not null,
  idempotency_key text not null unique,
  granted_at timestamptz not null default now(),
  unique (draw_id, profile_id, source_type, source_id)
);
create index raffle_ticket_grants_draw_idx on raffle_ticket_grants(draw_id, profile_id);

create or replace function guard_raffle_ticket_grant() returns trigger
language plpgsql as $$
declare v_status text; v_count integer;
begin
  select status into v_status from raffle_draws where id = new.draw_id;
  if v_status is null then
    raise exception 'draw % does not exist', new.draw_id;
  end if;
  if v_status not in ('funded','open') then
    raise exception 'tickets cannot be granted while draw is %', v_status;
  end if;
  select count(*) into v_count from raffle_ticket_grants
   where draw_id = new.draw_id and profile_id = new.profile_id;
  if v_count >= 50 then
    raise exception 'maximum 50 tickets per user per draw reached';
  end if;
  return new;
end;
$$;

drop trigger if exists raffle_ticket_grants_guard on raffle_ticket_grants;
create trigger raffle_ticket_grants_guard
  before insert on raffle_ticket_grants
  for each row execute function guard_raffle_ticket_grant();

create or replace function forbid_raffle_ticket_mutation() returns trigger
language plpgsql as $$
begin
  raise exception 'raffle ticket grants are append-only';
end;
$$;

drop trigger if exists raffle_ticket_grants_immutable on raffle_ticket_grants;
create trigger raffle_ticket_grants_immutable
  before update or delete on raffle_ticket_grants
  for each row execute function forbid_raffle_ticket_mutation();

create table raffle_freezes (
  id uuid primary key default gen_random_uuid(),
  draw_id uuid not null unique references raffle_draws(id) on delete cascade,
  frozen_at timestamptz not null default now(),
  tickets_hash text not null check (tickets_hash ~ '^[0-9a-f]{64}$'),
  ticket_count integer not null check (ticket_count > 0),
  tickets jsonb not null check (jsonb_typeof(tickets) = 'array'),
  created_at timestamptz not null default now()
);

create or replace function apply_raffle_freeze() returns trigger
language plpgsql as $$
declare v_status text;
begin
  select status into v_status from raffle_draws where id = new.draw_id for update;
  if v_status <> 'closed' then
    raise exception 'draw must be closed before tickets are frozen (status %)', v_status;
  end if;
  update raffle_draws
     set status = 'frozen', frozen_tickets_hash = new.tickets_hash,
         ticket_count = new.ticket_count, updated_at = now()
   where id = new.draw_id;
  return new;
end;
$$;

drop trigger if exists raffle_freezes_apply on raffle_freezes;
create trigger raffle_freezes_apply
  before insert on raffle_freezes
  for each row execute function apply_raffle_freeze();

create table raffle_prizes (
  id uuid primary key default gen_random_uuid(),
  draw_id uuid not null references raffle_draws(id) on delete cascade,
  rank integer not null check (rank > 0),
  title text not null,
  amount_minor bigint not null check (amount_minor > 0),
  currency char(3) not null default 'NGN',
  is_reserved boolean not null default false,
  created_at timestamptz not null default now(),
  unique (draw_id, rank)
);

create or replace function guard_raffle_prize() returns trigger
language plpgsql as $$
declare v_pool bigint; v_reserve bigint; v_funded timestamptz; v_sum bigint;
begin
  select prize_pool_minor, prize_reserve_minor, prize_funded_at
    into v_pool, v_reserve, v_funded from raffle_draws where id = new.draw_id;
  if v_funded is null or v_reserve < v_pool then
    raise exception 'draw prizes require a funded and reserved pool';
  end if;
  select coalesce(sum(amount_minor), 0) into v_sum from raffle_prizes
   where draw_id = new.draw_id and id <> new.id;
  if v_sum + new.amount_minor > v_pool then
    raise exception 'draw prize total % exceeds funded pool %', v_sum + new.amount_minor, v_pool;
  end if;
  new.is_reserved := true;
  return new;
end;
$$;

drop trigger if exists raffle_prizes_guard on raffle_prizes;
create trigger raffle_prizes_guard
  before insert or update on raffle_prizes
  for each row execute function guard_raffle_prize();

create table raffle_results (
  id uuid primary key default gen_random_uuid(),
  draw_id uuid not null references raffle_draws(id) on delete cascade,
  rank integer not null check (rank > 0),
  profile_id uuid not null references profiles(id) on delete restrict,
  ticket_grant_id uuid not null references raffle_ticket_grants(id) on delete restrict,
  prize_id uuid references raffle_prizes(id) on delete set null,
  published_at timestamptz not null default now(),
  unique (draw_id, rank),
  unique (draw_id, ticket_grant_id)
);
create index raffle_results_draw_idx on raffle_results(draw_id);

create or replace function guard_raffle_result() returns trigger
language plpgsql as $$
declare v_status text; v_owner uuid;
begin
  select status into v_status from raffle_draws where id = new.draw_id;
  if v_status not in ('drawn','published') then
    raise exception 'results can only be published for a drawn draw (status %)', v_status;
  end if;
  select profile_id into v_owner from raffle_ticket_grants where id = new.ticket_grant_id;
  if v_owner is distinct from new.profile_id then
    raise exception 'winning ticket does not belong to the winner';
  end if;
  return new;
end;
$$;

drop trigger if exists raffle_results_guard on raffle_results;
create trigger raffle_results_guard
  before insert on raffle_results
  for each row execute function guard_raffle_result();

-- ---------------------------------------------------------------------
-- 5. Policy defaults (proposals pending owner approval; tunable)
--    and neutralisation of legacy downline commission settings.
-- ---------------------------------------------------------------------
insert into settings(key, value, value_type, label, group_name) values
  ('growth.xp_checkin',             '{"v":5}'::jsonb,   'int', 'Proposed XP per daily check-in (pending owner approval)', 'growth'),
  ('growth.xp_verified_task',       '{"v":20}'::jsonb,  'int', 'Proposed XP per verified task (pending owner approval)', 'growth'),
  ('growth.xp_competition_entry',   '{"v":15}'::jsonb,  'int', 'Proposed XP per competition entry (pending owner approval)', 'growth'),
  ('growth.xp_activated_referral',  '{"v":25}'::jsonb,  'int', 'Proposed XP per activated referral (pending owner approval)', 'growth'),
  ('growth.referral_bonus_minor',   '{"v":20000}'::jsonb, 'int', 'Proposed one-time referral bonus in kobo (pending owner approval)', 'growth'),
  ('growth.referral_verified_tasks','{"v":3}'::jsonb,   'int', 'Verified referee tasks needed to qualify a referral bonus', 'growth'),
  ('growth.referral_monthly_cap',   '{"v":20}'::jsonb,  'int', 'Maximum qualified referrals per referrer per month', 'growth'),
  ('growth.manual_approval_threshold_minor', '{"v":5000000}'::jsonb, 'int', 'Payouts above this kobo value need a second approver', 'growth'),
  ('growth.max_tickets_per_draw',   '{"v":50}'::jsonb,  'int', 'Maximum free tickets per user per draw', 'growth')
on conflict (key) do nothing;

update settings set value = '{"v":0}'::jsonb, updated_at = now()
 where key in ('ambassador.referral_commission_percent_junior',
               'ambassador.referral_commission_percent_senior',
               'ambassador.referral_commission_percent_executive');

insert into flags(key, enabled, payload) values
  ('promotional_draws_enabled', false, '{"reason":"pending legal review"}'::jsonb)
on conflict (key) do nothing;

-- ---------------------------------------------------------------------
-- 6. RLS and grants
-- ---------------------------------------------------------------------
alter table growth_profiles enable row level security;
alter table xp_events enable row level security;
alter table daily_checkins enable row level security;
alter table daily_quizzes enable row level security;
alter table quiz_questions enable row level security;
alter table quiz_attempts enable row level security;
alter table activity_rewards enable row level security;
alter table loyalty_policy_versions enable row level security;
alter table loyalty_assessments enable row level security;
alter table loyalty_awards enable row level security;
alter table raffle_draws enable row level security;
alter table raffle_ticket_grants enable row level security;
alter table raffle_freezes enable row level security;
alter table raffle_results enable row level security;
alter table raffle_prizes enable row level security;

create policy growth_profiles_own_read on growth_profiles
  for select to authenticated using (profile_id = auth.uid());
create policy xp_events_own_read on xp_events
  for select to authenticated using (profile_id = auth.uid());
create policy daily_checkins_own_read on daily_checkins
  for select to authenticated using (profile_id = auth.uid());
create policy quiz_attempts_own_read on quiz_attempts
  for select to authenticated using (profile_id = auth.uid());
create policy activity_rewards_own_read on activity_rewards
  for select to authenticated using (profile_id = auth.uid());
create policy loyalty_assessments_own_read on loyalty_assessments
  for select to authenticated using (profile_id = auth.uid());
create policy loyalty_awards_own_read on loyalty_awards
  for select to authenticated using (profile_id = auth.uid());
create policy loyalty_policy_read on loyalty_policy_versions
  for select to authenticated using (published_at is not null);
create policy daily_quizzes_read on daily_quizzes
  for select to authenticated using (is_active = true);
create policy quiz_questions_read on quiz_questions
  for select to authenticated using (exists (select 1 from daily_quizzes q where q.id = quiz_id and q.is_active));
create policy raffle_draws_published_read on raffle_draws
  for select to authenticated using (status in ('open','closed','frozen','drawn','published'));
create policy raffle_prizes_read on raffle_prizes
  for select to authenticated using (exists (select 1 from raffle_draws d where d.id = draw_id and d.status in ('open','closed','frozen','drawn','published')));
create policy raffle_ticket_grants_own_read on raffle_ticket_grants
  for select to authenticated using (profile_id = auth.uid());
create policy raffle_results_published_read on raffle_results
  for select to authenticated using (published_at <= now());

revoke all on growth_profiles, xp_events, daily_checkins, daily_quizzes,
  quiz_questions, quiz_attempts, activity_rewards, loyalty_policy_versions,
  loyalty_assessments, loyalty_awards, raffle_draws, raffle_ticket_grants,
  raffle_freezes, raffle_results, raffle_prizes from anon, authenticated;
grant select on growth_profiles, xp_events, daily_checkins, daily_quizzes,
  quiz_questions, quiz_attempts, activity_rewards, loyalty_policy_versions,
  loyalty_assessments, loyalty_awards, raffle_draws, raffle_ticket_grants,
  raffle_results, raffle_prizes to authenticated;
