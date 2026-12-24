-- =====================================================================
-- 0027_messaging_ai_support_governance.sql
--
-- Durable records for conversations, messaging channels and outbox,
-- bot commands, assistant attachments/tool runs/approval gates, media
-- jobs, moderation/risk, support, policy versions, idempotency keys,
-- background jobs and non-secret service credential metadata.
-- =====================================================================

create table conversations (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('support','campaign','moderation','assistant','system')),
  subject text,
  status text not null default 'open' check (status in ('open','pending','closed','archived')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table conversation_participants (
  conversation_id uuid not null references conversations(id) on delete cascade,
  profile_id uuid not null references profiles(id) on delete cascade,
  participant_role text not null default 'member' check (participant_role in ('member','support','moderator','system')),
  joined_at timestamptz not null default now(),
  left_at timestamptz,
  primary key (conversation_id, profile_id)
);
create index conversation_participants_profile_idx on conversation_participants(profile_id);

create table messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references conversations(id) on delete cascade,
  sender_profile_id uuid references profiles(id) on delete set null,
  direction text not null default 'inbound' check (direction in ('inbound','outbound','system')),
  body text not null check (length(body) <= 10000),
  metadata_redacted jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index messages_conversation_idx on messages(conversation_id, created_at);

create table channel_events (
  id uuid primary key default gen_random_uuid(),
  channel text not null check (channel in ('whatsapp','telegram','email','sms','push')),
  external_event_id text not null,
  event_type text not null,
  signature_verified boolean not null default false,
  payload_redacted jsonb not null default '{}'::jsonb,
  processing_status text not null default 'received'
    check (processing_status in ('received','processed','ignored','rejected')),
  received_at timestamptz not null default now(),
  processed_at timestamptz,
  unique (channel, external_event_id),
  constraint channel_events_processed_needs_signature
    check (not (processing_status = 'processed' and signature_verified = false))
);
create index channel_events_channel_idx on channel_events(channel, received_at desc);

create table notification_outbox (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null references profiles(id) on delete cascade,
  channel text not null check (channel in ('in_app','email','whatsapp','telegram','push','sms')),
  template text not null,
  payload_redacted jsonb not null default '{}'::jsonb,
  dedupe_key text not null unique,
  status text not null default 'queued'
    check (status in ('queued','sending','delivered','failed','unknown','cancelled')),
  scheduled_for timestamptz not null default now(),
  provider_message_id text,
  delivered_at timestamptz,
  created_at timestamptz not null default now(),
  constraint notification_outbox_delivered_shape
    check (status <> 'delivered' or (provider_message_id is not null and delivered_at is not null))
);
create index notification_outbox_queue_idx on notification_outbox(status, scheduled_for);

create table notification_deliveries (
  id uuid primary key default gen_random_uuid(),
  outbox_id uuid not null references notification_outbox(id) on delete cascade,
  attempt_no integer not null check (attempt_no > 0),
  provider_message_id text unique,
  status text not null check (status in ('submitted','delivered','failed','unknown')),
  error_redacted text,
  created_at timestamptz not null default now(),
  unique (outbox_id, attempt_no)
);

create table bot_commands (
  id uuid primary key default gen_random_uuid(),
  channel text not null check (channel in ('whatsapp','telegram')),
  external_update_id text not null,
  profile_id uuid references profiles(id) on delete set null,
  command text not null,
  arguments_redacted jsonb not null default '{}'::jsonb,
  status text not null default 'received'
    check (status in ('received','handled','refused','ignored','failed')),
  created_at timestamptz not null default now(),
  handled_at timestamptz,
  unique (channel, external_update_id)
);

-- ---------------------------------------------------------------------
-- Assistant, media and model usage
-- ---------------------------------------------------------------------
create table agent_attachments (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null references profiles(id) on delete cascade,
  upload_id uuid not null references uploads(id) on delete restrict,
  attachment_kind text not null check (attachment_kind in ('image','audio','video','document')),
  created_at timestamptz not null default now()
);
create index agent_attachments_profile_idx on agent_attachments(profile_id);

create table agent_tool_runs (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null references profiles(id) on delete cascade,
  conversation_id uuid references conversations(id) on delete set null,
  tool_name text not null check (tool_name in (
    'read_campaign','draft_content','suggest_caption','describe_image',
    'transcribe_media','generate_image_variant','create_media_job',
    'summarize_report','support_reply_draft'
  )),
  arguments jsonb not null default '{}'::jsonb,
  result_redacted jsonb,
  status text not null default 'proposed'
    check (status in ('proposed','awaiting_approval','executed','denied','failed','cancelled')),
  requires_approval boolean not null default false,
  created_at timestamptz not null default now(),
  executed_at timestamptz
);
create index agent_tool_runs_profile_idx on agent_tool_runs(profile_id, created_at desc);

create table agent_approval_requests (
  id uuid primary key default gen_random_uuid(),
  tool_run_id uuid not null unique references agent_tool_runs(id) on delete cascade,
  requested_by uuid not null references profiles(id),
  approver_id uuid references profiles(id),
  status text not null default 'pending' check (status in ('pending','approved','rejected','expired')),
  decided_at timestamptz,
  note text,
  created_at timestamptz not null default now(),
  constraint agent_approval_maker_checker check (approver_id is null or approver_id <> requested_by),
  constraint agent_approval_decided_shape check (status = 'pending' or (approver_id is not null and decided_at is not null))
);

create table media_jobs (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null references profiles(id) on delete cascade,
  upload_id uuid references uploads(id) on delete set null,
  kind text not null check (kind in ('transcribe','caption','thumbnail','image_variant','moderate')),
  status text not null default 'queued'
    check (status in ('queued','running','succeeded','failed','cancelled')),
  progress integer not null default 0 check (progress between 0 and 100),
  idempotency_key text not null unique,
  error_redacted text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  finished_at timestamptz
);
create index media_jobs_profile_idx on media_jobs(profile_id, created_at desc);

create table model_usage (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid references profiles(id) on delete set null,
  tool_run_id uuid references agent_tool_runs(id) on delete set null,
  provider text not null,
  model text not null,
  input_units bigint not null default 0 check (input_units >= 0),
  output_units bigint not null default 0 check (output_units >= 0),
  cost_minor bigint not null default 0 check (cost_minor >= 0),
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- Moderation, risk and support
-- ---------------------------------------------------------------------
create table moderation_cases (
  id uuid primary key default gen_random_uuid(),
  entity_type text not null,
  entity_id text not null,
  reason text not null,
  status text not null default 'open' check (status in ('open','in_review','resolved','escalated')),
  assigned_to uuid references profiles(id),
  resolution text,
  created_at timestamptz not null default now(),
  resolved_at timestamptz,
  unique (entity_type, entity_id)
);

create table risk_flags (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid references profiles(id) on delete cascade,
  kind text not null check (kind in ('referral_ring','self_referral','device_shared','payment_mismatch','draw_anomaly','content_violation','other')),
  severity text not null default 'medium' check (severity in ('low','medium','high','critical')),
  status text not null default 'open' check (status in ('open','reviewing','cleared','confirmed')),
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  resolved_at timestamptz
);

create table support_tickets (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null references profiles(id) on delete cascade,
  subject text not null,
  priority text not null default 'normal' check (priority in ('low','normal','high','urgent')),
  status text not null default 'open' check (status in ('open','pending','resolved','closed')),
  assigned_to uuid references profiles(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table support_ticket_messages (
  id uuid primary key default gen_random_uuid(),
  ticket_id uuid not null references support_tickets(id) on delete cascade,
  sender_id uuid references profiles(id) on delete set null,
  body text not null check (length(body) <= 10000),
  created_at timestamptz not null default now()
);
create index support_ticket_messages_ticket_idx on support_ticket_messages(ticket_id, created_at);

-- ---------------------------------------------------------------------
-- Governance
-- ---------------------------------------------------------------------
create table policy_versions (
  policy_key text not null,
  version text not null,
  body text not null,
  effective_at timestamptz not null,
  published_at timestamptz,
  created_by uuid references profiles(id),
  created_at timestamptz not null default now(),
  primary key (policy_key, version)
);

create table idempotency_keys (
  scope text not null,
  key text not null,
  request_hash text,
  response jsonb,
  created_at timestamptz not null default now(),
  expires_at timestamptz,
  primary key (scope, key)
);

create table background_jobs (
  id uuid primary key default gen_random_uuid(),
  kind text not null,
  payload jsonb not null default '{}'::jsonb,
  state text not null default 'queued' check (state in ('queued','running','done','failed','cancelled')),
  run_after timestamptz not null default now(),
  attempts integer not null default 0 check (attempts >= 0),
  last_error text,
  locked_at timestamptz,
  created_at timestamptz not null default now()
);
create index background_jobs_claim_idx on background_jobs(state, run_after) where state = 'queued';

-- Metadata only: no secret values, tokens or keys may ever live in this table.
create table service_api_credentials_metadata (
  id uuid primary key default gen_random_uuid(),
  service text not null,
  key_name text not null,
  environment text not null check (environment in ('local','sandbox','production')),
  owner_account text,
  status text not null default 'not_configured'
    check (status in ('not_configured','configured_unverified','verified','revoked')),
  last_rotated_at timestamptz,
  notes text,
  created_at timestamptz not null default now(),
  unique (service, key_name, environment)
);

-- Seeded policy metadata (no secrets).
insert into service_api_credentials_metadata(service, key_name, environment, status) values
  ('whatsapp_cloud','WHATSAPP_ACCESS_TOKEN','production','not_configured'),
  ('whatsapp_cloud','WHATSAPP_APP_SECRET','production','not_configured'),
  ('whatsapp_cloud','WHATSAPP_VERIFY_TOKEN','production','not_configured'),
  ('telegram','TELEGRAM_BOT_TOKEN','production','not_configured'),
  ('telegram','TELEGRAM_WEBHOOK_SECRET','production','not_configured'),
  ('opay','OPAY_API_KEY','production','not_configured'),
  ('moniepoint','MONIEPOINT_API_KEY','production','not_configured'),
  ('monnify','MONNIFY_API_KEY','production','not_configured'),
  ('mtn','MTN_API_KEY','production','not_configured'),
  ('glo','GLO_API_KEY','production','not_configured'),
  ('airtel','AIRTEL_API_KEY','production','not_configured'),
  ('ai_provider','AI_API_KEY','production','not_configured')
on conflict (service, key_name, environment) do nothing;

-- ---------------------------------------------------------------------
-- RLS and grants
-- ---------------------------------------------------------------------
alter table conversations enable row level security;
alter table conversation_participants enable row level security;
alter table messages enable row level security;
alter table channel_events enable row level security;
alter table notification_outbox enable row level security;
alter table notification_deliveries enable row level security;
alter table bot_commands enable row level security;
alter table agent_attachments enable row level security;
alter table agent_tool_runs enable row level security;
alter table agent_approval_requests enable row level security;
alter table media_jobs enable row level security;
alter table model_usage enable row level security;
alter table moderation_cases enable row level security;
alter table risk_flags enable row level security;
alter table support_tickets enable row level security;
alter table support_ticket_messages enable row level security;
alter table policy_versions enable row level security;
alter table idempotency_keys enable row level security;
alter table background_jobs enable row level security;
alter table service_api_credentials_metadata enable row level security;

create policy conversations_participant_read on conversations
  for select to authenticated using (exists (
    select 1 from conversation_participants p where p.conversation_id = id and p.profile_id = auth.uid() and p.left_at is null));
create policy conversation_participants_read on conversation_participants
  for select to authenticated using (profile_id = auth.uid());
create policy messages_participant_read on messages
  for select to authenticated using (exists (
    select 1 from conversation_participants p where p.conversation_id = messages.conversation_id and p.profile_id = auth.uid() and p.left_at is null));
create policy notification_outbox_own_read on notification_outbox
  for select to authenticated using (profile_id = auth.uid());
create policy agent_attachments_own_read on agent_attachments
  for select to authenticated using (profile_id = auth.uid());
create policy agent_tool_runs_own_read on agent_tool_runs
  for select to authenticated using (profile_id = auth.uid());
create policy media_jobs_own_read on media_jobs
  for select to authenticated using (profile_id = auth.uid());
create policy risk_flags_own_read on risk_flags
  for select to authenticated using (profile_id = auth.uid());
create policy support_tickets_own_read on support_tickets
  for select to authenticated using (profile_id = auth.uid());
create policy support_ticket_messages_own_read on support_ticket_messages
  for select to authenticated using (exists (
    select 1 from support_tickets t where t.id = ticket_id and t.profile_id = auth.uid()));
create policy policy_versions_published_read on policy_versions
  for select to authenticated using (published_at is not null and published_at <= now());

revoke all on conversations, conversation_participants, messages, channel_events,
  notification_outbox, notification_deliveries, bot_commands, agent_attachments,
  agent_tool_runs, agent_approval_requests, media_jobs, model_usage,
  moderation_cases, risk_flags, support_tickets, support_ticket_messages,
  policy_versions, idempotency_keys, background_jobs,
  service_api_credentials_metadata from anon, authenticated;
grant select on conversations, conversation_participants, messages,
  notification_outbox, agent_attachments, agent_tool_runs, media_jobs,
  risk_flags, support_tickets, support_ticket_messages, policy_versions to authenticated;
