-- =====================================================================
-- 0025_competitions_creators.sql
--
-- Sponsored competitions, judging rubrics, deterministic result versions,
-- funded prize reserves, creator agreements and statements.
--
-- Revenue-share correction (supersedes the 60/40 note in the older
-- ENHANCEMENT-PLAN): creator gets 30% or 20%; Promota gets 70% or 80%.
-- 20% applies only to a disclosed commissioned / co-produced agreement.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Extend existing competitions / competition_entries
-- ---------------------------------------------------------------------
alter table competitions drop constraint if exists competitions_kind_check;
alter table competitions add constraint competitions_kind_check
  check (kind in ('sprint','raffle','creator','sponsored'));
alter table competitions add column sponsor_type text not null default 'promota'
  check (sponsor_type in ('promota','campaigner'));
alter table competitions add column sponsor_campaign_id uuid references campaigns(id) on delete set null;
alter table competitions add column prize_pool_minor bigint not null default 0 check (prize_pool_minor >= 0);
alter table competitions add column prize_reserved_minor bigint not null default 0 check (prize_reserved_minor >= 0);
alter table competitions add column prize_funded_at timestamptz;
alter table competitions add column timezone text not null default 'Africa/Lagos';
alter table competitions add column rules_version integer not null default 1 check (rules_version > 0);
alter table competitions add constraint competitions_prize_reserved_shape
  check (prize_reserved_minor <= prize_pool_minor
         and (prize_funded_at is null or prize_reserved_minor = prize_pool_minor)
         and (prize_reserved_minor = 0 or prize_funded_at is not null));

alter table competition_entries add column title text;
alter table competition_entries add column description text;
alter table competition_entries add column entry_url text check (entry_url is null or entry_url ~ '^https?://');
alter table competition_entries add column media_upload_id uuid references uploads(id) on delete set null;
alter table competition_entries add column licence_accepted_at timestamptz;
alter table competition_entries add column moderation_status text not null default 'pending'
  check (moderation_status in ('pending','approved','rejected','disqualified'));
alter table competition_entries add column updated_at timestamptz not null default now();

-- ---------------------------------------------------------------------
-- 2. Judging rubric, judge assignments, scores, results
-- ---------------------------------------------------------------------
create table judging_rubrics (
  id uuid primary key default gen_random_uuid(),
  competition_id uuid not null references competitions(id) on delete cascade,
  version integer not null check (version > 0),
  title text not null,
  status text not null default 'draft' check (status in ('draft','published','archived')),
  published_at timestamptz,
  created_by uuid references profiles(id),
  created_at timestamptz not null default now(),
  unique (competition_id, version),
  constraint judging_rubrics_published_shape check (status = 'draft' or published_at is not null)
);
create index judging_rubrics_comp_idx on judging_rubrics(competition_id, status);

create table rubric_criteria (
  id uuid primary key default gen_random_uuid(),
  rubric_id uuid not null references judging_rubrics(id) on delete cascade,
  name text not null,
  description text,
  max_score numeric(8,2) not null check (max_score > 0),
  weight_bp integer not null check (weight_bp > 0 and weight_bp <= 10000),
  unique (rubric_id, name)
);

create table judge_assignments (
  id uuid primary key default gen_random_uuid(),
  competition_id uuid not null references competitions(id) on delete cascade,
  entry_id uuid not null references competition_entries(id) on delete cascade,
  judge_id uuid not null references profiles(id) on delete cascade,
  conflict_of_interest boolean not null default false,
  conflict_note text,
  assigned_at timestamptz not null default now(),
  unique (entry_id, judge_id),
  constraint judge_assignments_conflict_note check (not conflict_of_interest or conflict_note is not null)
);
create index judge_assignments_judge_idx on judge_assignments(judge_id);

create table judge_scores (
  id uuid primary key default gen_random_uuid(),
  entry_id uuid not null references competition_entries(id) on delete cascade,
  judge_id uuid not null references profiles(id) on delete cascade,
  rubric_id uuid not null references judging_rubrics(id) on delete restrict,
  total_score numeric(10,2) not null check (total_score >= 0),
  criterion_scores jsonb not null default '{}'::jsonb,
  conflict_declared boolean not null default false,
  created_at timestamptz not null default now(),
  unique (entry_id, judge_id),
  foreign key (entry_id, judge_id) references judge_assignments(entry_id, judge_id) on delete cascade
);
create index judge_scores_entry_idx on judge_scores(entry_id);

create or replace function guard_judge_score() returns trigger
language plpgsql as $$
declare
  v_comp uuid; v_entry_comp uuid; v_rubric_comp uuid; v_status text; v_conflict boolean;
begin
  select competition_id into v_entry_comp from competition_entries where id = new.entry_id;
  select competition_id, status into v_rubric_comp, v_status from judging_rubrics where id = new.rubric_id;
  if v_entry_comp is null or v_rubric_comp is null or v_entry_comp <> v_rubric_comp then
    raise exception 'rubric % does not belong to the entry competition', new.rubric_id;
  end if;
  if v_status <> 'published' then
    raise exception 'rubric % must be published before scoring', new.rubric_id;
  end if;
  select conflict_of_interest into v_conflict from judge_assignments
   where entry_id = new.entry_id and judge_id = new.judge_id;
  if coalesce(v_conflict, false) then
    raise exception 'judge has declared a conflict of interest for entry %', new.entry_id;
  end if;
  return new;
end;
$$;

drop trigger if exists judge_scores_guard on judge_scores;
create trigger judge_scores_guard
  before insert on judge_scores
  for each row execute function guard_judge_score();

create table competition_results (
  id uuid primary key default gen_random_uuid(),
  competition_id uuid not null references competitions(id) on delete cascade,
  entry_id uuid not null references competition_entries(id) on delete cascade,
  version integer not null check (version > 0),
  rank integer not null check (rank > 0),
  tie_group integer,
  deterministic_key text not null,
  published_at timestamptz not null default now(),
  unique (competition_id, version, entry_id),
  unique (competition_id, version, rank)
);
create index competition_results_comp_idx on competition_results(competition_id, version);

-- ---------------------------------------------------------------------
-- 3. Prizes: guaranteed prizes require a funded and reserved pool
-- ---------------------------------------------------------------------
create table prizes (
  id uuid primary key default gen_random_uuid(),
  competition_id uuid not null references competitions(id) on delete cascade,
  rank integer not null check (rank > 0),
  title text not null,
  kind text not null default 'cash' check (kind in ('cash','reward_item','other')),
  amount_minor bigint not null check (amount_minor > 0),
  currency char(3) not null default 'NGN',
  status text not null default 'planned'
    check (status in ('planned','reserved','awarded','paid','cancelled')),
  winner_entry_id uuid references competition_entries(id) on delete set null,
  reward_intent_id uuid references reward_intents(id) on delete set null,
  created_at timestamptz not null default now(),
  unique (competition_id, rank)
);

create or replace function guard_prize_reserve() returns trigger
language plpgsql as $$
declare v_funded timestamptz; v_pool bigint; v_reserved bigint; v_sum bigint;
begin
  if new.status in ('reserved','awarded','paid') then
    select prize_funded_at, prize_pool_minor, prize_reserved_minor
      into v_funded, v_pool, v_reserved
      from competitions where id = new.competition_id;
    if v_funded is null or v_reserved < v_pool or v_pool <= 0 then
      raise exception 'prizes cannot be reserved or awarded before the prize pool is funded';
    end if;
    select coalesce(sum(amount_minor), 0) into v_sum
      from prizes
     where competition_id = new.competition_id
       and status <> 'cancelled'
       and id <> new.id;
    if v_sum + new.amount_minor > v_pool then
      raise exception 'prize total % exceeds funded pool %', v_sum + new.amount_minor, v_pool;
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists prizes_guard_reserve on prizes;
create trigger prizes_guard_reserve
  before insert or update on prizes
  for each row execute function guard_prize_reserve();

-- ---------------------------------------------------------------------
-- 4. Creator agreements, attributable receipts, statements and lines
-- ---------------------------------------------------------------------
create table creator_agreements (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null references profiles(id) on delete cascade,
  content_item_id uuid references content_items(id) on delete set null,
  competition_id uuid references competitions(id) on delete set null,
  entry_id uuid references competition_entries(id) on delete set null,
  agreement_type text not null check (agreement_type in ('original_creator','commissioned_co_produced')),
  share_bp integer not null check (share_bp in (2000,3000)),
  terms_version text not null,
  accepted_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  constraint creator_agreements_share_policy check (
    (agreement_type = 'original_creator' and share_bp = 3000)
    or (agreement_type = 'commissioned_co_produced' and share_bp = 2000)
  ),
  constraint creator_agreements_scope check (
    content_item_id is not null or competition_id is not null or entry_id is not null
  )
);
create index creator_agreements_profile_idx on creator_agreements(profile_id);

create table content_receipts (
  id uuid primary key default gen_random_uuid(),
  creator_profile_id uuid not null references profiles(id) on delete restrict,
  content_item_id uuid not null references content_items(id) on delete restrict,
  agreement_id uuid not null references creator_agreements(id) on delete restrict,
  provider text not null check (provider in ('youtube','other')),
  provider_receipt_id text not null,
  gross_minor bigint not null check (gross_minor > 0),
  currency char(3) not null default 'NGN',
  received_at timestamptz not null,
  attributable boolean not null default true,
  created_at timestamptz not null default now(),
  -- Idempotent receipt ingestion: the same provider receipt cannot be booked twice.
  unique (provider, provider_receipt_id),
  constraint content_receipts_attributable check (attributable)
);
create index content_receipts_creator_idx on content_receipts(creator_profile_id, received_at);

create or replace function guard_content_receipt() returns trigger
language plpgsql as $$
declare v_profile uuid; v_content uuid;
begin
  select profile_id, content_item_id into v_profile, v_content
    from creator_agreements where id = new.agreement_id;
  if v_profile is distinct from new.creator_profile_id then
    raise exception 'receipt creator does not match agreement creator';
  end if;
  if v_content is not null and v_content <> new.content_item_id then
    raise exception 'receipt content item does not match agreement content item';
  end if;
  return new;
end;
$$;

drop trigger if exists content_receipts_guard on content_receipts;
create trigger content_receipts_guard
  before insert on content_receipts
  for each row execute function guard_content_receipt();

create table creator_statements (
  id uuid primary key default gen_random_uuid(),
  creator_profile_id uuid not null references profiles(id) on delete restrict,
  period_start date not null,
  period_end date not null,
  currency char(3) not null default 'NGN',
  status text not null default 'draft' check (status in ('draft','issued','paid')),
  total_gross_minor bigint not null default 0 check (total_gross_minor >= 0),
  creator_share_minor bigint not null default 0 check (creator_share_minor >= 0),
  platform_share_minor bigint not null default 0 check (platform_share_minor >= 0),
  issued_at timestamptz,
  created_at timestamptz not null default now(),
  unique (creator_profile_id, period_start, period_end),
  constraint creator_statements_period check (period_end >= period_start),
  constraint creator_statements_balanced
    check (creator_share_minor + platform_share_minor = total_gross_minor),
  constraint creator_statements_issued_shape check (status = 'draft' or issued_at is not null)
);

create table creator_statement_lines (
  id uuid primary key default gen_random_uuid(),
  statement_id uuid not null references creator_statements(id) on delete cascade,
  receipt_id uuid not null unique references content_receipts(id) on delete restrict,
  agreement_id uuid not null references creator_agreements(id) on delete restrict,
  gross_minor bigint not null check (gross_minor > 0),
  creator_bp integer not null check (creator_bp in (2000,3000)),
  creator_share_minor bigint not null check (creator_share_minor >= 0),
  platform_share_minor bigint not null check (platform_share_minor >= 0),
  created_at timestamptz not null default now(),
  constraint creator_statement_lines_balanced
    check (creator_share_minor + platform_share_minor = gross_minor)
);
create index creator_statement_lines_stmt_idx on creator_statement_lines(statement_id);

create or replace function guard_statement_line() returns trigger
language plpgsql as $$
declare v_bp integer; v_receipt_gross bigint; v_expected bigint; v_creator uuid; v_stmt_creator uuid;
begin
  select share_bp into v_bp from creator_agreements where id = new.agreement_id;
  if v_bp is distinct from new.creator_bp then
    raise exception 'line share % does not match agreement share %', new.creator_bp, v_bp;
  end if;
  select gross_minor into v_receipt_gross from content_receipts where id = new.receipt_id;
  if v_receipt_gross is distinct from new.gross_minor then
    raise exception 'line gross does not match receipt gross';
  end if;
  v_expected := round(new.gross_minor * new.creator_bp / 10000.0)::bigint;
  if new.creator_share_minor <> v_expected then
    raise exception 'creator share % must equal rounded % of gross (%)', new.creator_share_minor, v_expected, new.creator_bp;
  end if;
  select creator_profile_id into v_stmt_creator from creator_statements where id = new.statement_id;
  select creator_profile_id into v_creator from content_receipts where id = new.receipt_id;
  if v_stmt_creator is distinct from v_creator then
    raise exception 'receipt creator does not match statement creator';
  end if;
  return new;
end;
$$;

drop trigger if exists creator_statement_lines_guard on creator_statement_lines;
create trigger creator_statement_lines_guard
  before insert on creator_statement_lines
  for each row execute function guard_statement_line();

create or replace function rollup_statement_totals() returns trigger
language plpgsql as $$
begin
  update creator_statements s
     set total_gross_minor = agg.gross,
         creator_share_minor = agg.creator,
         platform_share_minor = agg.platform
    from (
      select coalesce(sum(gross_minor), 0)::bigint as gross,
             coalesce(sum(creator_share_minor), 0)::bigint as creator,
             coalesce(sum(platform_share_minor), 0)::bigint as platform
        from creator_statement_lines where statement_id = new.statement_id
    ) agg
   where s.id = new.statement_id;
  return new;
end;
$$;

drop trigger if exists creator_statement_lines_rollup on creator_statement_lines;
create trigger creator_statement_lines_rollup
  after insert on creator_statement_lines
  for each row execute function rollup_statement_totals();

create or replace function forbid_statement_line_mutation() returns trigger
language plpgsql as $$
begin
  raise exception 'creator statement lines are append-only';
end;
$$;

drop trigger if exists creator_statement_lines_immutable on creator_statement_lines;
create trigger creator_statement_lines_immutable
  before update or delete on creator_statement_lines
  for each row execute function forbid_statement_line_mutation();

-- ---------------------------------------------------------------------
-- 5. RLS and grants
-- ---------------------------------------------------------------------
alter table judging_rubrics enable row level security;
alter table rubric_criteria enable row level security;
alter table judge_assignments enable row level security;
alter table judge_scores enable row level security;
alter table competition_results enable row level security;
alter table prizes enable row level security;
alter table creator_agreements enable row level security;
alter table content_receipts enable row level security;
alter table creator_statements enable row level security;
alter table creator_statement_lines enable row level security;

create policy judging_rubrics_published_read on judging_rubrics
  for select to authenticated using (status = 'published');
create policy rubric_criteria_published_read on rubric_criteria
  for select to authenticated using (exists (select 1 from judging_rubrics r where r.id = rubric_id and r.status = 'published'));
create policy judge_assignments_own_read on judge_assignments
  for select to authenticated using (judge_id = auth.uid());
create policy judge_scores_own_read on judge_scores
  for select to authenticated using (judge_id = auth.uid());
create policy competition_results_published_read on competition_results
  for select to authenticated using (published_at <= now());
create policy prizes_published_read on prizes
  for select to authenticated using (status in ('reserved','awarded','paid'));
create policy creator_agreements_own_read on creator_agreements
  for select to authenticated using (profile_id = auth.uid());
create policy content_receipts_own_read on content_receipts
  for select to authenticated using (creator_profile_id = auth.uid());
create policy creator_statements_own_read on creator_statements
  for select to authenticated using (creator_profile_id = auth.uid());
create policy creator_statement_lines_own_read on creator_statement_lines
  for select to authenticated using (exists (select 1 from creator_statements s where s.id = statement_id and s.creator_profile_id = auth.uid()));

revoke all on judging_rubrics, rubric_criteria, judge_assignments, judge_scores,
  competition_results, prizes, creator_agreements, content_receipts,
  creator_statements, creator_statement_lines from anon, authenticated;
grant select on judging_rubrics, rubric_criteria, judge_assignments, judge_scores,
  competition_results, prizes, creator_agreements, content_receipts,
  creator_statements, creator_statement_lines to authenticated;
