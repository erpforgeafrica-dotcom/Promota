-- =====================================================================
-- 0023_promotion_work.sql
--
-- Reconciles the handover's promotion work entities with the existing
-- `tasks` / `task_proofs` tables. `promotion_tasks` is the existing `tasks`
-- table (extended here); submissions and verification decisions gain durable
-- one-to-many history while legacy task_proofs stays intact.
-- =====================================================================

alter table tasks add column content_version_id uuid references content_versions(id) on delete set null;
alter table tasks add column schedule_slot_id uuid references schedule_slots(id) on delete set null;
alter table tasks add column task_window_start timestamptz;
alter table tasks add column task_window_end timestamptz;
alter table tasks add column evidence_requirements jsonb not null default '[]'::jsonb;
alter table tasks add column withdrawn_at timestamptz;
alter table tasks add constraint tasks_window_valid
  check (task_window_start is null or task_window_end is null or task_window_end > task_window_start);

create table task_assignments (
  id uuid primary key default gen_random_uuid(),
  task_id uuid not null references tasks(id) on delete cascade,
  profile_id uuid not null references profiles(id) on delete cascade,
  assigned_by uuid references profiles(id),
  assigned_at timestamptz not null default now(),
  state text not null default 'assigned'
    check (state in ('assigned','withdrawn','expired','completed')),
  withdrawal_reason text,
  unique (task_id, profile_id),
  constraint task_assignments_withdrawn_shape
    check ((state = 'withdrawn') = (withdrawal_reason is not null))
);
create unique index task_assignments_one_active_per_task
  on task_assignments(task_id) where state = 'assigned';
create index task_assignments_profile_idx on task_assignments(profile_id, state);

create or replace function apply_task_assignment() returns trigger
language plpgsql as $$
begin
  update tasks
     set assigned_to = new.profile_id,
         assigned_at = coalesce(assigned_at, now()),
         state = case when state = 'draft' then 'assigned'::task_state else state end,
         updated_at = now()
   where id = new.task_id;
  return new;
end;
$$;

drop trigger if exists task_assignments_apply on task_assignments;
create trigger task_assignments_apply
  after insert on task_assignments
  for each row execute function apply_task_assignment();

create table task_submissions (
  id uuid primary key default gen_random_uuid(),
  task_id uuid not null references tasks(id) on delete cascade,
  profile_id uuid not null references profiles(id) on delete cascade,
  public_url text not null check (public_url ~ '^https?://'),
  note text,
  evidence jsonb not null default '{}'::jsonb,
  idempotency_key text not null unique,
  status text not null default 'submitted'
    check (status in ('submitted','superseded','withdrawn')),
  created_at timestamptz not null default now()
);
create index task_submissions_task_idx on task_submissions(task_id, created_at desc);
create index task_submissions_profile_idx on task_submissions(profile_id, created_at desc);

create or replace function guard_task_submission() returns trigger
language plpgsql as $$
declare v_task tasks%rowtype;
begin
  select * into v_task from tasks where id = new.task_id for update;
  if not found then
    raise exception 'task % not found', new.task_id;
  end if;
  if v_task.assigned_to is distinct from new.profile_id then
    raise exception 'task % is not assigned to profile %', new.task_id, new.profile_id;
  end if;
  if v_task.state <> 'assigned' then
    raise exception 'task % is not accepting submissions (state %)', new.task_id, v_task.state;
  end if;
  if v_task.task_window_start is not null and now() < v_task.task_window_start then
    raise exception 'task % window has not opened', new.task_id;
  end if;
  if v_task.task_window_end is not null and now() > v_task.task_window_end then
    raise exception 'task % window has closed', new.task_id;
  end if;
  return new;
end;
$$;

drop trigger if exists task_submissions_guard on task_submissions;
create trigger task_submissions_guard
  before insert on task_submissions
  for each row execute function guard_task_submission();

create or replace function apply_task_submission() returns trigger
language plpgsql as $$
begin
  update tasks
     set state = 'submitted',
         submitted_at = now(),
         proof_url = new.public_url,
         updated_at = now()
   where id = new.task_id and state = 'assigned';
  return new;
end;
$$;

drop trigger if exists task_submissions_apply on task_submissions;
create trigger task_submissions_apply
  after insert on task_submissions
  for each row execute function apply_task_submission();

create table task_verifications (
  id uuid primary key default gen_random_uuid(),
  submission_id uuid not null unique references task_submissions(id) on delete cascade,
  reviewer_id uuid not null references profiles(id),
  decision text not null check (decision in ('verified','rejected','needs_more_evidence')),
  reason text,
  created_at timestamptz not null default now()
);

-- Separation of duties: a promoter cannot verify their own submission.
-- A rejection must carry a reason so the promoter can act on it.
create or replace function guard_task_verification() returns trigger
language plpgsql as $$
declare v_profile uuid; v_task uuid;
begin
  select profile_id, task_id into v_profile, v_task from task_submissions where id = new.submission_id;
  if v_profile = new.reviewer_id then
    raise exception 'a promoter cannot verify their own submission';
  end if;
  if new.decision = 'rejected' and coalesce(btrim(new.reason), '') = '' then
    raise exception 'a rejection requires a reason';
  end if;
  return new;
end;
$$;

drop trigger if exists task_verifications_guard on task_verifications;
create trigger task_verifications_guard
  before insert on task_verifications
  for each row execute function guard_task_verification();

create or replace function apply_task_verification() returns trigger
language plpgsql as $$
declare v_task uuid; v_state task_state;
begin
  select task_id into v_task from task_submissions where id = new.submission_id;
  if new.decision = 'verified' then
    update tasks set state = 'approved', reviewed_by = new.reviewer_id, updated_at = now()
     where id = v_task and state in ('submitted','checking');
  elsif new.decision = 'rejected' then
    update tasks set state = 'rejected', reviewed_by = new.reviewer_id,
           rejection_reason = new.reason, updated_at = now()
     where id = v_task and state in ('submitted','checking');
  end if;
  return new;
end;
$$;

drop trigger if exists task_verifications_apply on task_verifications;
create trigger task_verifications_apply
  after insert on task_verifications
  for each row execute function apply_task_verification();

-- RLS: promoters read their own assignments/submissions; tasks' existing
-- owner policies stay untouched. Verification history is server/ops only.
alter table task_assignments enable row level security;
alter table task_submissions enable row level security;
alter table task_verifications enable row level security;

create policy task_assignments_own_read on task_assignments
  for select to authenticated using (profile_id = auth.uid());
create policy task_submissions_own_read on task_submissions
  for select to authenticated using (profile_id = auth.uid());

revoke all on task_assignments, task_submissions, task_verifications
  from anon, authenticated;
grant select on task_assignments, task_submissions to authenticated;
