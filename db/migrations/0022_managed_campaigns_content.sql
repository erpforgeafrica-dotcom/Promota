-- =====================================================================
-- 0022_managed_campaigns_content.sql
--
-- Reconciles managed campaigns, content versions, approvals, scheduling,
-- publications, evidence and metric snapshots with the existing `campaigns`
-- table. Existing funding/escrow columns in campaigns are untouched.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Extend existing campaigns (no parallel campaign model).
-- ---------------------------------------------------------------------
alter table campaigns add column content_mode text not null default 'supplied'
  check (content_mode in ('supplied','promota_created','hybrid'));
alter table campaigns add column funding_state text not null default 'unfunded'
  check (funding_state in ('unfunded','pending','funded','partially_consumed','depleted','refunded'));
alter table campaigns add column approval_state text not null default 'draft'
  check (approval_state in ('draft','submitted','approved','changes_requested','rejected'));
alter table campaigns add column destination_url text;
alter table campaigns add column target_platforms text[] not null default '{}';
alter table campaigns add column target_location text;
alter table campaigns add column audience text;
alter table campaigns add column brand_rules text;
alter table campaigns add column disclosure_required boolean not null default true;

-- Supports the campaigner workspace list and operations queue.
create index campaigns_owner_updated_idx on campaigns(owner_id, updated_at desc);

create table campaign_budget_lines (
  id uuid primary key default gen_random_uuid(),
  campaign_id uuid not null references campaigns(id) on delete cascade,
  category text not null check (category in
    ('prize','production','administration','promotion','creator_content','contingency')),
  label text not null,
  amount_minor bigint not null check (amount_minor > 0),
  currency char(3) not null default 'NGN',
  spent_minor bigint not null default 0 check (spent_minor >= 0),
  created_at timestamptz not null default now(),
  constraint campaign_budget_lines_no_over_spend check (spent_minor <= amount_minor),
  unique (campaign_id, category, label)
);
create index campaign_budget_lines_campaign_idx on campaign_budget_lines(campaign_id);

create table campaign_public_destinations (
  id uuid primary key default gen_random_uuid(),
  campaign_id uuid not null references campaigns(id) on delete cascade,
  kind text not null check (kind in ('website','landing_page','social_post','channel','handle')),
  url text not null check (url ~ '^https?://'),
  platform text,
  handle text,
  is_public boolean not null default true,
  verified boolean not null default false,
  verified_at timestamptz,
  created_at timestamptz not null default now(),
  unique (campaign_id, url),
  constraint campaign_public_destinations_verified_shape
    check (not verified or verified_at is not null)
);
create index campaign_public_destinations_campaign_idx on campaign_public_destinations(campaign_id);

-- ---------------------------------------------------------------------
-- 2. Uploads and assets (private storage references; no binary in SQL).
-- ---------------------------------------------------------------------
create table uploads (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references profiles(id) on delete cascade,
  storage_path text not null unique,
  original_name text,
  mime_type text not null,
  byte_size bigint not null check (byte_size > 0),
  sha256 text not null check (sha256 ~ '^[0-9a-f]{64}$'),
  scan_status text not null default 'pending'
    check (scan_status in ('pending','clean','infected','failed')),
  is_private boolean not null default true,
  created_at timestamptz not null default now()
);
create index uploads_owner_idx on uploads(owner_id, created_at desc);

create table campaign_assets (
  campaign_id uuid not null references campaigns(id) on delete cascade,
  upload_id uuid not null references uploads(id) on delete restrict,
  asset_role text not null check (asset_role in ('logo','image','video','source_footage','brief','other')),
  created_at timestamptz not null default now(),
  primary key (campaign_id, upload_id, asset_role)
);

-- ---------------------------------------------------------------------
-- 3. Content items, immutable versions, licences and approvals.
-- ---------------------------------------------------------------------
create table content_items (
  id uuid primary key default gen_random_uuid(),
  campaign_id uuid not null references campaigns(id) on delete cascade,
  title text not null,
  origin text not null default 'campaigner' check (origin in ('campaigner','promota')),
  current_version_id uuid,
  created_by uuid references profiles(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index content_items_campaign_idx on content_items(campaign_id, created_at desc);

create table content_versions (
  id uuid primary key default gen_random_uuid(),
  content_item_id uuid not null references content_items(id) on delete cascade,
  version_no integer not null check (version_no > 0),
  body text,
  content_hash text not null check (content_hash ~ '^[0-9a-f]{64}$'),
  asset_manifest jsonb not null default '[]'::jsonb,
  approval_status text not null default 'draft'
    check (approval_status in ('draft','submitted','approved','changes_requested','rejected')),
  moderation_status text not null default 'pending'
    check (moderation_status in ('pending','clear','flagged','blocked')),
  created_by uuid references profiles(id),
  created_at timestamptz not null default now(),
  unique (content_item_id, version_no)
);
create index content_versions_status_idx on content_versions(approval_status);

alter table content_items
  add constraint content_items_current_version_fk
  foreign key (current_version_id) references content_versions(id) on delete set null;

alter table campaigns
  add column approved_content_version_id uuid references content_versions(id) on delete set null;

create table content_assets (
  content_version_id uuid not null references content_versions(id) on delete cascade,
  upload_id uuid not null references uploads(id) on delete restrict,
  asset_role text not null check (asset_role in ('primary_image','video','caption','thumbnail','alt_text_source','other')),
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  primary key (content_version_id, upload_id, asset_role)
);

create table content_licences (
  id uuid primary key default gen_random_uuid(),
  content_version_id uuid not null references content_versions(id) on delete cascade,
  licence_type text not null check (licence_type in ('owned','licensed','commissioned','public_domain')),
  permitted_uses text[] not null default '{}',
  territory text,
  expires_at timestamptz,
  terms_version text not null,
  accepted_by uuid references profiles(id),
  accepted_at timestamptz,
  created_at timestamptz not null default now(),
  constraint content_licences_accepted_shape
    check (accepted_by is null or accepted_at is not null)
);
create index content_licences_version_idx on content_licences(content_version_id);

create table content_approvals (
  id uuid primary key default gen_random_uuid(),
  content_version_id uuid not null references content_versions(id) on delete cascade,
  reviewer_id uuid not null references profiles(id),
  decision text not null check (decision in ('approved','changes_requested','rejected')),
  note text,
  checklist jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index content_approvals_version_idx on content_approvals(content_version_id, created_at desc);

-- The approval row is the source of truth; keep the version's status in
-- lock-step inside the same transaction so no approved version can exist
-- without a reviewer record, and no later approval can be silently ignored.
create or replace function apply_content_approval() returns trigger
language plpgsql as $$
begin
  update content_versions
     set approval_status = new.decision,
         moderation_status = case when new.decision = 'approved' then 'clear' else moderation_status end
   where id = new.content_version_id;
  if new.decision = 'approved' then
    update campaigns c
       set approved_content_version_id = new.content_version_id,
           approval_state = 'approved',
           updated_at = now()
      from content_items ci
     where ci.id = (select content_item_id from content_versions where id = new.content_version_id)
       and c.id = ci.campaign_id;
  end if;
  return new;
end;
$$;

drop trigger if exists content_approvals_apply on content_approvals;
create trigger content_approvals_apply
  after insert on content_approvals
  for each row execute function apply_content_approval();

-- ---------------------------------------------------------------------
-- 4. Scheduling, publications, evidence and metrics.
-- ---------------------------------------------------------------------
create table schedule_slots (
  id uuid primary key default gen_random_uuid(),
  campaign_id uuid not null references campaigns(id) on delete cascade,
  content_version_id uuid not null references content_versions(id) on delete restrict,
  platform text not null,
  scheduled_for timestamptz not null,
  timezone text not null default 'Africa/Lagos',
  status text not null default 'planned'
    check (status in ('planned','assigned','published','skipped','cancelled','failed')),
  created_by uuid references profiles(id),
  created_at timestamptz not null default now(),
  unique (campaign_id, content_version_id, platform, scheduled_for)
);
create index schedule_slots_campaign_idx on schedule_slots(campaign_id, scheduled_for);

create table publications (
  id uuid primary key default gen_random_uuid(),
  campaign_id uuid not null references campaigns(id) on delete cascade,
  schedule_slot_id uuid references schedule_slots(id) on delete set null,
  content_version_id uuid not null references content_versions(id) on delete restrict,
  platform text not null,
  public_handle text,
  public_url text check (public_url is null or public_url ~ '^https?://'),
  status text not null default 'pending'
    check (status in ('pending','published','failed','removed','unverified','verified')),
  published_at timestamptz,
  created_at timestamptz not null default now(),
  constraint publications_published_shape
    check (status not in ('published','verified') or (public_url is not null and published_at is not null))
);
create index publications_campaign_idx on publications(campaign_id, created_at desc);

-- Publishing requires an approved content version. The check lives in the
-- database so no API or script can skip content approval.
create or replace function assert_publication_content_approved() returns trigger
language plpgsql as $$
declare v_status text;
begin
  select approval_status into v_status from content_versions where id = new.content_version_id;
  if v_status is distinct from 'approved' then
    raise exception 'content version % is not approved (status %)', new.content_version_id, coalesce(v_status,'missing');
  end if;
  if not exists (select 1 from content_items ci where ci.id = (select content_item_id from content_versions where id = new.content_version_id) and ci.campaign_id = new.campaign_id) then
    raise exception 'content version % does not belong to campaign %', new.content_version_id, new.campaign_id;
  end if;
  return new;
end;
$$;

drop trigger if exists publications_require_approved_content on publications;
create trigger publications_require_approved_content
  before insert or update of content_version_id on publications
  for each row execute function assert_publication_content_approved();

create table publication_evidence (
  id uuid primary key default gen_random_uuid(),
  publication_id uuid not null references publications(id) on delete cascade,
  evidence_type text not null check (evidence_type in ('public_url_fetch','provider_api','manual_public_check','screenshot','self_report')),
  snapshot_url text,
  snapshot_hash text,
  captured_at timestamptz not null default now(),
  verification_method text not null check (verification_method in
    ('public_url_fetch','provider_api','manual_public_check','screenshot_only','promoter_self_report')),
  verification_status text not null default 'pending'
    check (verification_status in ('pending','verified','rejected','inconclusive')),
  verified_by uuid references profiles(id),
  verified_at timestamptz,
  notes text,
  created_at timestamptz not null default now(),
  -- A promoter's click or a bare screenshot is never sufficient proof.
  constraint publication_evidence_verified_needs_real_method
    check (
      verification_status <> 'verified'
      or (verification_method in ('public_url_fetch','provider_api','manual_public_check')
          and verified_by is not null and verified_at is not null)
    )
);
create index publication_evidence_publication_idx on publication_evidence(publication_id, created_at desc);

create table metric_snapshots (
  id uuid primary key default gen_random_uuid(),
  publication_id uuid not null references publications(id) on delete cascade,
  metric_name text not null,
  value bigint not null check (value >= 0),
  source text not null,
  captured_at timestamptz not null default now(),
  unique (publication_id, metric_name, source, captured_at)
);
create index metric_snapshots_publication_idx on metric_snapshots(publication_id, captured_at desc);

-- ---------------------------------------------------------------------
-- 5. RLS: campaign-scoped read for owners; no direct client writes.
-- ---------------------------------------------------------------------
alter table campaign_budget_lines enable row level security;
alter table campaign_public_destinations enable row level security;
alter table uploads enable row level security;
alter table campaign_assets enable row level security;
alter table content_items enable row level security;
alter table content_versions enable row level security;
alter table content_assets enable row level security;
alter table content_licences enable row level security;
alter table content_approvals enable row level security;
alter table schedule_slots enable row level security;
alter table publications enable row level security;
alter table publication_evidence enable row level security;
alter table metric_snapshots enable row level security;

create policy campaign_budget_lines_owner_read on campaign_budget_lines
  for select to authenticated using (exists (select 1 from campaigns c where c.id = campaign_id and c.owner_id = auth.uid()));
create policy campaign_public_destinations_owner_read on campaign_public_destinations
  for select to authenticated using (exists (select 1 from campaigns c where c.id = campaign_id and c.owner_id = auth.uid()));
create policy uploads_owner_read on uploads
  for select to authenticated using (owner_id = auth.uid());
create policy campaign_assets_owner_read on campaign_assets
  for select to authenticated using (exists (select 1 from campaigns c where c.id = campaign_id and c.owner_id = auth.uid()));
create policy content_items_owner_read on content_items
  for select to authenticated using (exists (select 1 from campaigns c where c.id = campaign_id and c.owner_id = auth.uid()));
create policy content_versions_owner_read on content_versions
  for select to authenticated using (exists (
    select 1 from content_items ci join campaigns c on c.id = ci.campaign_id
    where ci.id = content_item_id and c.owner_id = auth.uid()));
create policy content_assets_owner_read on content_assets
  for select to authenticated using (exists (
    select 1 from content_versions cv join content_items ci on ci.id = cv.content_item_id join campaigns c on c.id = ci.campaign_id
    where cv.id = content_version_id and c.owner_id = auth.uid()));
create policy content_licences_owner_read on content_licences
  for select to authenticated using (exists (
    select 1 from content_versions cv join content_items ci on ci.id = cv.content_item_id join campaigns c on c.id = ci.campaign_id
    where cv.id = content_version_id and c.owner_id = auth.uid()));
create policy content_approvals_owner_read on content_approvals
  for select to authenticated using (exists (
    select 1 from content_versions cv join content_items ci on ci.id = cv.content_item_id join campaigns c on c.id = ci.campaign_id
    where cv.id = content_version_id and c.owner_id = auth.uid()));
create policy schedule_slots_owner_read on schedule_slots
  for select to authenticated using (exists (select 1 from campaigns c where c.id = campaign_id and c.owner_id = auth.uid()));
create policy publications_owner_read on publications
  for select to authenticated using (exists (select 1 from campaigns c where c.id = campaign_id and c.owner_id = auth.uid()));
create policy publication_evidence_owner_read on publication_evidence
  for select to authenticated using (exists (
    select 1 from publications p join campaigns c on c.id = p.campaign_id
    where p.id = publication_id and c.owner_id = auth.uid()));
create policy metric_snapshots_owner_read on metric_snapshots
  for select to authenticated using (exists (
    select 1 from publications p join campaigns c on c.id = p.campaign_id
    where p.id = publication_id and c.owner_id = auth.uid()));

revoke all on campaign_budget_lines, campaign_public_destinations, uploads,
  campaign_assets, content_items, content_versions, content_assets,
  content_licences, content_approvals, schedule_slots, publications,
  publication_evidence, metric_snapshots from anon, authenticated;
grant select on campaign_budget_lines, campaign_public_destinations, uploads,
  campaign_assets, content_items, content_versions, content_assets,
  content_licences, content_approvals, schedule_slots, publications,
  publication_evidence, metric_snapshots to authenticated;
