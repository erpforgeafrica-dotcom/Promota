-- =====================================================================
-- 0021_identity_access_extensions.sql
--
-- Reconciles the handover's identity/access contract with the existing
-- schema. It does NOT create a parallel user model: `profiles` + auth.users
-- remain the identity root. This migration adds multi-role membership,
-- durable session/OTP/MFA/consent records, notification preferences,
-- messaging identities and expiring account-link challenges.
--
-- Forward-only. Requires 0001-0020.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Additional fine-grained permissions (existing app_role enum stays
--    intact for backward compatibility with existing API checks).
-- ---------------------------------------------------------------------
insert into permissions(key, description) values
  ('campaign.moderate',      'moderate campaign content and approve versions'),
  ('payout.prepare',         'prepare reward/payout batches'),
  ('payout.approve',         'independently approve high-value payouts'),
  ('competition.manage',     'manage competitions, rubrics and judging'),
  ('draw.manage',            'open, freeze and publish promotional draws'),
  ('creator.manage',         'manage creator agreements and statements'),
  ('assistant.audit',        'inspect assistant tool runs and approvals'),
  ('support.manage',         'manage support tickets and risk review')
on conflict (key) do nothing;

insert into role_permissions(role, perm) values
  ('support','support.manage'),
  ('finance','payout.prepare'),
  ('finance','creator.manage'),
  ('admin','campaign.moderate'),
  ('admin','payout.prepare'),
  ('admin','competition.manage'),
  ('admin','draw.manage'),
  ('admin','creator.manage'),
  ('admin','assistant.audit'),
  ('admin','support.manage')
on conflict do nothing;

-- Owner gets every permission that exists at this point.
insert into role_permissions(role, perm)
select 'owner', key from permissions
on conflict do nothing;

-- ---------------------------------------------------------------------
-- 2. Multi-role membership (least privilege; legacy profiles.role remains
--    the primary display role and is still guarded by profiles_role_guard).
-- ---------------------------------------------------------------------
create table user_roles (
  profile_id uuid not null references profiles(id) on delete cascade,
  role_name text not null check (role_name in (
    'owner','administrator','operations_manager','finance_operator',
    'finance_approver','content_agent','moderator','campaigner','promoter',
    'creator','judge','support_agent','risk_reviewer','auditor','ai_service_agent'
  )),
  granted_by uuid references profiles(id),
  granted_at timestamptz not null default now(),
  revoked_at timestamptz,
  primary key (profile_id, role_name),
  constraint user_roles_revoked_after_grant check (revoked_at is null or revoked_at >= granted_at)
);
create index user_roles_role_idx on user_roles(role_name) where revoked_at is null;

-- ---------------------------------------------------------------------
-- 3. Durable authentication artefacts. Secrets are stored ONLY as hashes.
-- ---------------------------------------------------------------------
create table auth_identities (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null references profiles(id) on delete cascade,
  provider text not null check (provider in ('phone','email','google','github','whatsapp','telegram')),
  provider_subject_hash text not null,
  verified_at timestamptz,
  created_at timestamptz not null default now(),
  unique (provider, provider_subject_hash)
);
create index auth_identities_profile_idx on auth_identities(profile_id);

create table sessions (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null references profiles(id) on delete cascade,
  token_hash text not null unique,
  issued_at timestamptz not null default now(),
  expires_at timestamptz not null,
  revoked_at timestamptz,
  last_seen_at timestamptz,
  ip_hash text,
  user_agent text,
  constraint sessions_expiry_after_issue check (expires_at > issued_at),
  constraint sessions_revoked_after_issue check (revoked_at is null or revoked_at >= issued_at)
);
create index sessions_profile_idx on sessions(profile_id, expires_at desc);

create table otp_challenges (
  id uuid primary key default gen_random_uuid(),
  phone_e164 text not null,
  purpose text not null default 'signin' check (purpose in ('signin','step_up','account_link')),
  code_hash text not null,
  expires_at timestamptz not null,
  attempts integer not null default 0 check (attempts between 0 and 5),
  max_attempts integer not null default 5 check (max_attempts between 1 and 10),
  consumed_at timestamptz,
  created_at timestamptz not null default now(),
  constraint otp_challenges_expiry check (expires_at > created_at)
);
create index otp_challenges_phone_idx on otp_challenges(phone_e164, created_at desc);

create table mfa_challenges (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null references profiles(id) on delete cascade,
  method text not null check (method in ('totp','passkey','otp')),
  challenge_hash text not null unique,
  expires_at timestamptz not null,
  consumed_at timestamptz,
  attempts integer not null default 0 check (attempts between 0 and 5),
  created_at timestamptz not null default now(),
  constraint mfa_challenges_expiry check (expires_at > created_at)
);

create table consent_records (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null references profiles(id) on delete cascade,
  policy_key text not null,
  policy_version text not null,
  granted boolean not null,
  recorded_at timestamptz not null default now(),
  evidence_ref text,
  unique (profile_id, policy_key, policy_version)
);

create table notification_preferences (
  profile_id uuid primary key references profiles(id) on delete cascade,
  in_app boolean not null default true,
  email boolean not null default false,
  whatsapp boolean not null default false,
  telegram boolean not null default false,
  push boolean not null default false,
  sms_fallback boolean not null default false,
  quiet_hours_start time,
  quiet_hours_end time,
  daily_external_cap integer not null default 3 check (daily_external_cap between 0 and 10),
  updated_at timestamptz not null default now(),
  constraint notification_preferences_quiet_pair
    check ((quiet_hours_start is null) = (quiet_hours_end is null))
);

-- A one-time, expiring link code. Only the HMAC/hash is stored.
create table account_link_challenges (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null references profiles(id) on delete cascade,
  channel text not null check (channel in ('whatsapp','telegram','email')),
  code_hash text not null unique,
  expires_at timestamptz not null,
  consumed_at timestamptz,
  created_at timestamptz not null default now(),
  constraint account_link_expiry check (expires_at > created_at)
);
create index account_link_profile_idx on account_link_challenges(profile_id, channel, expires_at desc);

create table messaging_identities (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null references profiles(id) on delete cascade,
  channel text not null check (channel in ('whatsapp','telegram','email','sms')),
  external_id text not null,
  external_id_hash text not null,
  verified_at timestamptz,
  linked_at timestamptz not null default now(),
  revoked_at timestamptz,
  metadata jsonb not null default '{}'::jsonb,
  unique (channel, external_id_hash)
);
create unique index messaging_identities_one_active_per_channel
  on messaging_identities(profile_id, channel) where revoked_at is null;
create index messaging_identities_profile_idx on messaging_identities(profile_id);

-- ---------------------------------------------------------------------
-- 4. RLS and grants: web roles read only their own rows; all writes are
--    server-side. auth_identities, sessions, otp/mfa tables are server-only.
-- ---------------------------------------------------------------------
alter table user_roles enable row level security;
alter table auth_identities enable row level security;
alter table sessions enable row level security;
alter table otp_challenges enable row level security;
alter table mfa_challenges enable row level security;
alter table consent_records enable row level security;
alter table notification_preferences enable row level security;
alter table account_link_challenges enable row level security;
alter table messaging_identities enable row level security;

create policy user_roles_own_read on user_roles
  for select to authenticated using (profile_id = auth.uid());
create policy consent_records_own_read on consent_records
  for select to authenticated using (profile_id = auth.uid());
create policy notification_preferences_own_read on notification_preferences
  for select to authenticated using (profile_id = auth.uid());
create policy messaging_identities_own_read on messaging_identities
  for select to authenticated using (profile_id = auth.uid());
create policy account_link_challenges_own_read on account_link_challenges
  for select to authenticated using (profile_id = auth.uid());
create policy sessions_own_read on sessions
  for select to authenticated using (profile_id = auth.uid());

revoke all on user_roles, auth_identities, sessions, otp_challenges,
  mfa_challenges, consent_records, notification_preferences,
  account_link_challenges, messaging_identities from anon, authenticated;
grant select on user_roles, consent_records, notification_preferences,
  messaging_identities, account_link_challenges, sessions to authenticated;
