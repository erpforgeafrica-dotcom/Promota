#!/usr/bin/env node
/**
 * managed-growth.test.mjs — PGlite tests for migrations 0021-0027.
 *
 * These deliberately write straight to Postgres (bypassing the API) to prove
 * the database itself enforces the handover's guardrails: approval before
 * publication, evidence quality, task verification separation, reward
 * idempotency / UNKNOWN no-retry, maker-checker approvals, funded prize
 * pools, creator 20/30 share rounding, Lagos check-in uniqueness, monthly
 * referral cap, draw commitment/freeze/reveal, allow-listed AI tools and
 * RLS-enabled-by-default.
 *
 * Scope note: PGlite runs as superuser, so RLS *policy behaviour* with real
 * JWTs is not proven here; this suite asserts RLS is enabled and policies
 * exist, and the live JWT proof remains a separate venue.
 */
import { randomUUID, createHash } from 'node:crypto';
import { withDb, migrate } from '../scripts/migrateUp.mjs';

let pass = 0, fail = 0;
const check = (label, ok, detail) => {
  console.log(ok ? `  PASS  ${label}` : `  FAIL  ${label}${detail ? `\n          -> ${detail}` : ''}`);
  if (ok) pass++; else fail++;
};

async function rejects(db, label, sql, expectFragment) {
  await db.exec('begin');
  let err = null;
  try { await db.exec(sql); await db.exec('commit'); }
  catch (e) { err = e; try { await db.exec('rollback'); } catch { /* already rolled back */ } }
  if (!err) { check(label, false, 'database ACCEPTED a write it must refuse'); return; }
  const msg = String(err.message || err);
  const ok = !expectFragment || msg.toLowerCase().includes(expectFragment.toLowerCase());
  check(label, ok, ok ? '' : `rejected for wrong reason: wanted "${expectFragment}", got "${msg.split('\n')[0]}"`);
}

async function accepts(db, label, sql) {
  await db.exec('begin');
  try { await db.exec(sql); await db.exec('commit'); check(label, true); return true; }
  catch (e) { try { await db.exec('rollback'); } catch { /* clean */ } check(label, false, String(e.message || e).split('\n')[0]); return false; }
}

async function scalar(db, sql, params) {
  const r = await db.query(sql, params);
  return Object.values(r.rows[0] || {})[0];
}

const OWNER = 'a0000000-0000-4000-8000-000000000001';
const PROMOTER = 'a0000000-0000-4000-8000-000000000002';
const REVIEWER = 'a0000000-0000-4000-8000-000000000003';
const CAMP = 'a0000000-0000-4000-8000-000000000010';
const ITEM = 'a0000000-0000-4000-8000-000000000020';
const VERSION = 'a0000000-0000-4000-8000-000000000021';
const VERSION_DRAFT = 'a0000000-0000-4000-8000-000000000022';
const PUB = 'a0000000-0000-4000-8000-000000000030';
const TASK = 'a0000000-0000-4000-8000-000000000040';
const SUB = 'a0000000-0000-4000-8000-000000000041';

const NEW_TABLES = [
  'user_roles','auth_identities','sessions','otp_challenges','mfa_challenges','consent_records',
  'notification_preferences','account_link_challenges','messaging_identities',
  'campaign_budget_lines','campaign_public_destinations','uploads','campaign_assets','content_items',
  'content_versions','content_assets','content_licences','content_approvals','schedule_slots',
  'publications','publication_evidence','metric_snapshots',
  'task_assignments','task_submissions','task_verifications',
  'provider_connections','provider_events','payment_intents','reward_destinations','provider_products',
  'reward_catalog_items','reward_intents','reward_attempts','reward_redemptions','reconciliation_runs',
  'reconciliation_items','approvals',
  'judging_rubrics','rubric_criteria','judge_assignments','judge_scores','competition_results','prizes',
  'creator_agreements','content_receipts','creator_statements','creator_statement_lines',
  'growth_profiles','xp_events','daily_checkins','daily_quizzes','quiz_questions','quiz_attempts',
  'activity_rewards','loyalty_policy_versions','loyalty_assessments','loyalty_awards','raffle_draws',
  'raffle_ticket_grants','raffle_freezes','raffle_results','raffle_prizes',
  'conversations','conversation_participants','messages','channel_events','notification_outbox',
  'notification_deliveries','bot_commands','agent_attachments','agent_tool_runs','agent_approval_requests',
  'media_jobs','model_usage','moderation_cases','risk_flags','support_tickets','support_ticket_messages',
  'policy_versions','idempotency_keys','background_jobs','service_api_credentials_metadata',
];

await withDb(async db => {
  await migrate(db, { quiet: true });

  await db.exec(`
    insert into auth.users (id, email) values
      ('${OWNER}', 'owner@test.local'),
      ('${PROMOTER}', 'promoter@test.local'),
      ('${REVIEWER}', 'reviewer@test.local');
    insert into profiles (id, role, state, display_name, phone_e164, phone_verified_at, kyc_tier, age_verified_at) values
      ('${OWNER}', 'business', 'active', 'Brand Owner', '08031000001', now(), 't2', now()),
      ('${PROMOTER}', 'promoter', 'active', 'Ada Promoter', '08031000002', now(), 't2', now()),
      ('${REVIEWER}', 'admin', 'active', 'Rita Reviewer', '08031000003', now(), 't2', now());
    insert into campaigns (id, owner_id, title, brief, platform, objective, state,
                           budget_minor, price_per_outcome_minor, promoter_share_bp,
                           fraud_reserve_bp, margin_floor_bp, hold_hours)
    values ('${CAMP}', '${OWNER}', 'Launch campaign', 'brief', 'instagram', 'click', 'draft',
            1000000, 5000, 7000, 500, 0, 72);
  `);
  // Fund escrow through the repaired double-entry function: D escrow / C cash.
  await db.exec(`select fund_campaign_escrow('${CAMP}', 1000000, '${OWNER}', 'test funding', 'fund-test-1');`);
  {
    const bal = Number(await scalar(db, `select coalesce(sum(case when p.direction='D' then p.amount_minor else -p.amount_minor end),0)
      from postings p join accounts a on a.id=p.account_id where a.scope='campaign' and a.scope_id='${CAMP}'`));
    check('fund_campaign_escrow credits escrow debit-normal (+1000000 kobo)', bal === 1000000, `balance=${bal}`);
  }
  await accepts(db, 'a fully funded campaign can go live (launch gate sees the escrow credit)',
    `update campaigns set state='live' where id='${CAMP}'`);

  /* ---------------------------------------------------------- 1. RLS + schema */
  {
    const secured = await db.query(
      `select count(*)::int as n from pg_class where relnamespace = 'public'::regnamespace
         and relkind = 'r' and relname = any($1::text[]) and relrowsecurity = true`, [NEW_TABLES]);
    check(`all ${NEW_TABLES.length} new tables have RLS enabled`, secured.rows[0].n === NEW_TABLES.length, `got ${secured.rows[0].n}`);
    const policies = await db.query(
      `select count(*)::int as n from pg_policies where schemaname = 'public'`);
    check('RLS policies exist on the reconciled schema', policies.rows[0].n > 50, `count=${policies.rows[0].n}`);
    const rawCols = await db.query(
      `select table_name || '.' || column_name as col from information_schema.columns
        where table_schema = 'public' and table_name in
          ('provider_connections','account_link_challenges','sessions','otp_challenges','service_api_credentials_metadata')
          and column_name in ('access_token','api_key','secret','password','token','code','pin','raw_credentials')`);
    check('no raw credential/token/code columns on connection/session/link tables', rawCols.rows.length === 0,
      rawCols.rows.map(r => r.col).join(', '));
    const roles = await db.query(`select count(*)::int as n from pg_policies where tablename = 'reward_intents'`);
    check('reward intents are covered by an RLS policy', roles.rows[0].n > 0);
    await accepts(db, 'a user can hold multiple role memberships',
      `insert into user_roles(profile_id, role_name) values ('${PROMOTER}','promoter'),('${PROMOTER}','creator')`);
    await rejects(db, 'unknown role names are refused',
      `insert into user_roles(profile_id, role_name) values ('${PROMOTER}','superuser')`, 'user_roles_role_name_check');
  }

  /* ---------------------------------------------------------- 2. content workflow */
  {
    await db.exec(`
      insert into content_items(id, campaign_id, title, created_by) values ('${ITEM}', '${CAMP}', 'Launch post', '${OWNER}');
      insert into content_versions(id, content_item_id, version_no, body, content_hash, approval_status, created_by)
      values ('${VERSION}', '${ITEM}', 1, 'Try it now', repeat('a',64), 'draft', '${OWNER}'),
             ('${VERSION_DRAFT}', '${ITEM}', 2, 'Draft v2', repeat('b',64), 'draft', '${OWNER}');
    `);
    await rejects(db, 'a publication cannot reference an unapproved content version',
      `insert into publications(campaign_id, content_version_id, platform) values ('${CAMP}', '${VERSION}', 'instagram')`,
      'not approved');
    await accepts(db, 'an approval record moves the content version to approved and updates the campaign',
      `insert into content_approvals(content_version_id, reviewer_id, decision) values ('${VERSION}', '${REVIEWER}', 'approved')`);
    const row = (await db.query(`select cv.approval_status, c.approval_state, c.approved_content_version_id
      from content_versions cv, campaigns c where cv.id='${VERSION}' and c.id='${CAMP}'`)).rows[0];
    check('approval is reflected on version + campaign', row.approval_status === 'approved' &&
      row.approval_state === 'approved' && row.approved_content_version_id === VERSION, JSON.stringify(row));
    await accepts(db, 'an approved version can be scheduled/published',
      `insert into publications(id, campaign_id, content_version_id, platform) values ('${PUB}', '${CAMP}', '${VERSION}', 'instagram')`);
    await accepts(db, 'metric snapshots store non-negative counts',
      `insert into metric_snapshots(publication_id, metric_name, value, source) values ('${PUB}','views',1200,'manual_public_check')`);
    await rejects(db, 'a bare screenshot/self-report cannot be marked verified evidence',
      `insert into publication_evidence(publication_id, evidence_type, verification_method, verification_status, verified_by, verified_at)
       values ('${PUB}','screenshot','screenshot_only','verified','${REVIEWER}',now())`, 'publication_evidence_verified_needs_real_method');
    await accepts(db, 'evidence verified via public URL fetch with a reviewer is accepted',
      `insert into publication_evidence(publication_id, evidence_type, verification_method, verification_status, verified_by, verified_at)
       values ('${PUB}','public_url_fetch','public_url_fetch','verified','${REVIEWER}',now())`);
    await accepts(db, 'content licence acceptance can be recorded',
      `insert into content_licences(content_version_id, licence_type, permitted_uses, terms_version, accepted_by, accepted_at)
       values ('${VERSION}','owned',array['organic','paid_ads'],'v1','${OWNER}',now())`);
  }

  /* ---------------------------------------------------------- 3. promotion work */
  {
    await db.exec(`
      insert into tasks(id, campaign_id, state, caption, tracked_link, reward_minor, action_type, content_version_id)
      values ('${TASK}', '${CAMP}', 'draft', 'Post launch', 'https://brand.example/launch', 5000, 'post', '${VERSION}');
    `);
    await accepts(db, 'assigning a task creates one active assignment and moves the task to assigned',
      `insert into task_assignments(task_id, profile_id, assigned_by) values ('${TASK}', '${PROMOTER}', '${OWNER}')`);
    const st = (await db.query(`select state, assigned_to from tasks where id='${TASK}'`)).rows[0];
    check('task now assigned to promoter', st.state === 'assigned' && st.assigned_to === PROMOTER, JSON.stringify(st));
    await rejects(db, 'a second active assignment for the same task is refused',
      `insert into task_assignments(task_id, profile_id) values ('${TASK}', '${PROMOTER}')`, 'duplicate key');
    await accepts(db, 'the assignee can submit public URL evidence',
      `insert into task_submissions(id, task_id, profile_id, public_url, idempotency_key)
       values ('${SUB}', '${TASK}', '${PROMOTER}', 'https://instagram.com/p/abc', 'sub-1')`);
    const st2 = (await db.query(`select state, proof_url from tasks where id='${TASK}'`)).rows[0];
    check('submission moves task to submitted and stores proof URL', st2.state === 'submitted' && st2.proof_url === 'https://instagram.com/p/abc', JSON.stringify(st2));
    await accepts(db, 'a second task can be assigned to prove submission idempotency',
      `insert into tasks(id, campaign_id, state, caption, tracked_link, reward_minor, action_type, content_version_id)
       values ('a0000000-0000-4000-8000-000000000042','${CAMP}','draft','Second post','https://brand.example/2',5000,'post','${VERSION}');
       insert into task_assignments(task_id, profile_id, assigned_by)
       values ('a0000000-0000-4000-8000-000000000042','${PROMOTER}','${OWNER}')`);
    await rejects(db, 'reusing a submission idempotency key on another task is refused',
      `insert into task_submissions(task_id, profile_id, public_url, idempotency_key)
       values ('a0000000-0000-4000-8000-000000000042', '${PROMOTER}', 'https://instagram.com/p/def', 'sub-1')`, 'duplicate key');
    await rejects(db, 'a promoter cannot verify their own submission',
      `insert into task_verifications(submission_id, reviewer_id, decision) values ('${SUB}', '${PROMOTER}', 'verified')`,
      'cannot verify their own');
    await rejects(db, 'a rejection must carry a reason',
      `insert into task_verifications(submission_id, reviewer_id, decision) values ('${SUB}', '${REVIEWER}', 'rejected')`,
      'requires a reason');
    await accepts(db, 'a reviewer can verify a submission',
      `insert into task_verifications(submission_id, reviewer_id, decision) values ('${SUB}', '${REVIEWER}', 'verified')`);
    const st3 = (await db.query(`select state from tasks where id='${TASK}'`)).rows[0];
    check('verification moves task to approved', st3.state === 'approved', st3.state);
  }

  /* ---------------------------------------------------------- 4. rewards */
  {
    const RI = 'b0000000-0000-4000-8000-000000000001';
    await accepts(db, 'a reward intent is reserved against funded campaign escrow',
      `insert into reward_intents(id, source_type, source_id, profile_id, campaign_id, amount_minor, idempotency_key, state)
       values ('${RI}','task','task-1','${PROMOTER}','${CAMP}', 10000, 'reward-1', 'RESERVED')`);
    await rejects(db, 'the same eligible source cannot produce a second reward',
      `insert into reward_intents(source_type, source_id, profile_id, campaign_id, amount_minor, idempotency_key, state)
       values ('task','task-1','${PROMOTER}','${CAMP}', 10000, 'reward-2', 'RESERVED')`, 'duplicate key');
    await rejects(db, 'reward intents cannot overdraw the campaign escrow reserve',
      `insert into reward_intents(source_type, source_id, profile_id, campaign_id, amount_minor, idempotency_key, state)
       values ('task','task-2','${PROMOTER}','${CAMP}', 995000, 'reward-big', 'RESERVED')`, 'reserve overdraft');
    await accepts(db, 'first reward attempt is accepted and the intent becomes PROCESSING',
      `insert into reward_attempts(reward_intent_id, idempotency_key, provider, amount_minor, state)
       values ('${RI}', 'attempt-1', 'opay', 10000, 'SUBMITTED')`);
    const state1 = await scalar(db, `select state from reward_intents where id='${RI}'`);
    check('intent is PROCESSING after attempt submission', state1 === 'PROCESSING', state1);
    await rejects(db, 'no second attempt while the first is unresolved',
      `insert into reward_attempts(reward_intent_id, idempotency_key, provider, amount_minor, state)
       values ('${RI}', 'attempt-2', 'moniepoint', 10000, 'SUBMITTED')`, 'previous outcome is unresolved');
    await accepts(db, 'an ambiguous response can be recorded as UNKNOWN',
      `update reward_attempts set state = 'UNKNOWN' where reward_intent_id='${RI}'`);
    check('intent becomes UNKNOWN', (await scalar(db, `select state from reward_intents where id='${RI}'`)) === 'UNKNOWN');
    await rejects(db, 'no fallback provider attempt while the outcome is UNKNOWN',
      `insert into reward_attempts(reward_intent_id, idempotency_key, provider, amount_minor, state)
       values ('${RI}', 'attempt-3', 'moniepoint', 10000, 'SUBMITTED')`, 'previous outcome is unresolved');
    await rejects(db, 'reward method cannot change after fulfilment started',
      `update reward_intents set selected_method = 'cash' where id='${RI}';
       update reward_intents set selected_method = 'data' where id='${RI}'`, 'cannot change');
    await rejects(db, 'submitted attempt provider identity is immutable',
      `update reward_attempts set provider='monnify' where reward_intent_id='${RI}'`, 'immutable');
    await accepts(db, 'reconciliation can settle an UNKNOWN attempt',
      `update reward_attempts set state='SETTLED', provider_ref='opay-ref-1' where reward_intent_id='${RI}'`);
    check('intent becomes SETTLED', (await scalar(db, `select state from reward_intents where id='${RI}'`)) === 'SETTLED');
    await rejects(db, 'a settled reward cannot be re-attempted',
      `insert into reward_attempts(reward_intent_id, idempotency_key, provider, amount_minor, state)
       values ('${RI}', 'attempt-4', 'opay', 10000, 'SUBMITTED')`, 'cannot be attempted');

    // definitive FAILED may be retried; attempt_no is assigned monotonically
    const RI2 = 'b0000000-0000-4000-8000-000000000002';
    await db.exec(`insert into reward_intents(id, source_type, source_id, profile_id, campaign_id, amount_minor, idempotency_key, state)
      values ('${RI2}','task','task-3','${PROMOTER}','${CAMP}', 8000, 'reward-3', 'RESERVED');
      insert into reward_attempts(reward_intent_id, idempotency_key, provider, amount_minor, state)
      values ('${RI2}', 'attempt-3a', 'opay', 8000, 'FAILED');`);
    await accepts(db, 'after a definitive FAILED outcome a new attempt is allowed',
      `insert into reward_attempts(reward_intent_id, idempotency_key, provider, amount_minor, state)
       values ('${RI2}', 'attempt-3b', 'opay', 8000, 'SUBMITTED')`);
    const nos = await db.query(`select attempt_no from reward_attempts where reward_intent_id='${RI2}' order by attempt_no`);
    check('attempt numbers are server-assigned 1,2', nos.rows.map(r => r.attempt_no).join(',') === '1,2', JSON.stringify(nos.rows));

    // provider event dedupe + signature requirement
    await accepts(db, 'a signed provider event is stored once',
      `insert into provider_events(provider, external_event_id, event_type, signature_verified, processing_status)
       values ('flutterwave','evt-1','charge.completed', true, 'processed')`);
    await rejects(db, 'duplicate provider events are refused',
      `insert into provider_events(provider, external_event_id, event_type, signature_verified)
       values ('flutterwave','evt-1','charge.completed', true)`, 'duplicate key');
    await rejects(db, 'unsigned provider events cannot be marked processed',
      `insert into provider_events(provider, external_event_id, event_type, signature_verified, processing_status)
       values ('flutterwave','evt-2','charge.completed', false, 'processed')`, 'provider_events_processed_needs_signature');

    // maker-checker approvals
    const APR = 'b0000000-0000-4000-8000-000000000010';
    await db.exec(`insert into approvals(id, kind, entity_type, entity_id, requested_by, threshold_minor)
      values ('${APR}','high_value_payout','reward_intent','${RI2}','${OWNER}',5000000)`);
    await rejects(db, 'requester cannot approve their own high-value payout request',
      `update approvals set approver_id='${OWNER}', status='approved', decided_at=now() where id='${APR}'`,
      'requester cannot approve');
    await accepts(db, 'a different approver can approve',
      `update approvals set approver_id='${REVIEWER}', status='approved', decided_at=now() where id='${APR}'`);
  }

  /* ---------------------------------------------------------- 5. competitions + creators */
  {
    const COMP = 'c0000000-0000-4000-8000-000000000001';
    const COMP2 = 'c0000000-0000-4000-8000-000000000002';
    await db.exec(`
      insert into competitions(id, title, kind, start_at, end_at, prize_pool_minor, prize_reserved_minor, prize_funded_at)
      values ('${COMP}','Creator Cup','creator', now(), now() + interval '7 days', 100000, 100000, now()),
             ('${COMP2}','Unfunded Cup','creator', now(), now() + interval '7 days', 100000, 0, null);
    `);
    await rejects(db, 'prizes cannot be reserved before the pool is funded',
      `insert into prizes(competition_id, rank, title, amount_minor, status) values ('${COMP2}',1,'First',50000,'reserved')`,
      'before the prize pool is funded');
    await accepts(db, 'a prize reserved against a funded pool is accepted',
      `insert into prizes(competition_id, rank, title, amount_minor, status) values ('${COMP}',1,'First',50000,'reserved')`);
    await rejects(db, 'prize totals cannot exceed the funded pool',
      `insert into prizes(competition_id, rank, title, amount_minor, status) values ('${COMP}',2,'Too big',60000,'reserved')`,
      'exceeds funded pool');

    const ENTRY = 'c0000000-0000-4000-8000-000000000010';
    const RUBRIC = 'c0000000-0000-4000-8000-000000000020';
    const JUDGE = 'c0000000-0000-4000-8000-000000000011';
    await db.exec(`
      insert into auth.users(id, email) values ('${JUDGE}','judge@test.local');
      insert into profiles(id, role, state, display_name, phone_e164, phone_verified_at)
      values ('${JUDGE}','promoter','active','Jide Judge','08031000004', now());
      insert into competition_entries(id, competition_id, profile_id, title, entry_url)
      values ('${ENTRY}','${COMP}','${PROMOTER}','My entry','https://youtube.com/watch?v=abc');
      insert into judging_rubrics(id, competition_id, version, title, status) values ('${RUBRIC}','${COMP}',1,'Rubric v1','draft');
      insert into judge_assignments(competition_id, entry_id, judge_id) values ('${COMP}','${ENTRY}','${JUDGE}');
    `);
    await rejects(db, 'a draft rubric cannot be used to score',
      `insert into judge_scores(entry_id, judge_id, rubric_id, total_score) values ('${ENTRY}','${JUDGE}','${RUBRIC}',8)`,
      'must be published');
    await db.exec(`update judging_rubrics set status='published', published_at=now() where id='${RUBRIC}'`);
    await accepts(db, 'a judge can score an assigned entry on a published rubric',
      `insert into judge_scores(entry_id, judge_id, rubric_id, total_score) values ('${ENTRY}','${JUDGE}','${RUBRIC}',8.5)`);
    await rejects(db, 'one judge can score an entry only once',
      `insert into judge_scores(entry_id, judge_id, rubric_id, total_score) values ('${ENTRY}','${JUDGE}','${RUBRIC}',9)`, 'duplicate key');
    const ENTRY2 = 'c0000000-0000-4000-8000-000000000012';
    await db.exec(`insert into competition_entries(id, competition_id, profile_id) values ('${ENTRY2}','${COMP}','${OWNER}');
      insert into judge_assignments(competition_id, entry_id, judge_id, conflict_of_interest, conflict_note)
      values ('${COMP}','${ENTRY2}','${JUDGE}', true, 'family');`);
    await rejects(db, 'a judge with a declared conflict cannot score that entry',
      `insert into judge_scores(entry_id, judge_id, rubric_id, total_score) values ('${ENTRY2}','${JUDGE}','${RUBRIC}',9)`,
      'conflict of interest');

    // creator agreements
    const AGREEMENT = 'c0000000-0000-4000-8000-000000000030';
    const AGREEMENT20 = 'c0000000-0000-4000-8000-000000000031';
    await rejects(db, 'arbitrary creator revenue-share percentages are refused',
      `insert into creator_agreements(profile_id, content_item_id, agreement_type, share_bp, terms_version)
       values ('${PROMOTER}','${ITEM}','original_creator',2500,'v1')`, 'share_bp');
    await rejects(db, 'original creator content cannot be set to 20%',
      `insert into creator_agreements(profile_id, content_item_id, agreement_type, share_bp, terms_version)
       values ('${PROMOTER}','${ITEM}','original_creator',2000,'v1')`, 'share_policy');
    await accepts(db, 'original creator agreement at 30% is accepted',
      `insert into creator_agreements(id, profile_id, content_item_id, agreement_type, share_bp, terms_version)
       values ('${AGREEMENT}','${PROMOTER}','${ITEM}','original_creator',3000,'v1')`);
    await accepts(db, 'commissioned/co-produced agreement at 20% is accepted',
      `insert into creator_agreements(id, profile_id, content_item_id, agreement_type, share_bp, terms_version)
       values ('${AGREEMENT20}','${PROMOTER}','${ITEM}','commissioned_co_produced',2000,'v2')`);
    const RECEIPT = 'c0000000-0000-4000-8000-000000000040';
    const STMT = 'c0000000-0000-4000-8000-000000000050';
    await db.exec(`
      insert into content_receipts(id, creator_profile_id, content_item_id, agreement_id, provider, provider_receipt_id, gross_minor, received_at)
      values ('${RECEIPT}','${PROMOTER}','${ITEM}','${AGREEMENT}','youtube','yt-receipt-1',100000, now());
      insert into creator_statements(id, creator_profile_id, period_start, period_end)
      values ('${STMT}','${PROMOTER}','2026-12-01','2026-12-31');
    `);
    await rejects(db, 'the same provider receipt cannot be booked twice',
      `insert into content_receipts(creator_profile_id, content_item_id, agreement_id, provider, provider_receipt_id, gross_minor, received_at)
       values ('${PROMOTER}','${ITEM}','${AGREEMENT}','youtube','yt-receipt-1',100000, now())`, 'duplicate key');
    await rejects(db, 'statement line creator share must be exact to the kobo',
      `insert into creator_statement_lines(statement_id, receipt_id, agreement_id, gross_minor, creator_bp, creator_share_minor, platform_share_minor)
       values ('${STMT}','${RECEIPT}','${AGREEMENT}',100000,3000,31000,69000)`, 'must equal rounded');
    await accepts(db, 'a correct 30/70 statement line is accepted',
      `insert into creator_statement_lines(statement_id, receipt_id, agreement_id, gross_minor, creator_bp, creator_share_minor, platform_share_minor)
       values ('${STMT}','${RECEIPT}','${AGREEMENT}',100000,3000,30000,70000)`);
    const totals = (await db.query(`select total_gross_minor, creator_share_minor, platform_share_minor from creator_statements where id='${STMT}'`)).rows[0];
    check('statement totals roll up to 100000 = 30000 creator + 70000 Promota',
      Number(totals.total_gross_minor) === 100000 && Number(totals.creator_share_minor) === 30000 && Number(totals.platform_share_minor) === 70000,
      JSON.stringify(totals));
    await rejects(db, 'creator statement lines are append-only',
      `update creator_statement_lines set creator_share_minor = 30001 where statement_id='${STMT}'`, 'append-only');
    await rejects(db, 'a receipt can only be allocated to one statement line',
      `insert into creator_statement_lines(statement_id, receipt_id, agreement_id, gross_minor, creator_bp, creator_share_minor, platform_share_minor)
       values ('${STMT}','${RECEIPT}','${AGREEMENT}',100000,3000,30000,70000)`, 'duplicate key');
  }

  /* ---------------------------------------------------------- 6. growth + referrals + draws */
  {
    await accepts(db, 'a Lagos-calendar daily check-in is recorded once',
      `insert into daily_checkins(profile_id) values ('${PROMOTER}')`);
    await rejects(db, 'the same profile cannot check in twice on the same Lagos day',
      `insert into daily_checkins(profile_id) values ('${PROMOTER}')`, 'duplicate key');
    const today = await scalar(db, `select lagos_today()`);
    const checkinDay = await scalar(db, `select checkin_day from daily_checkins where profile_id='${PROMOTER}'`);
    check('check-in day defaults to Lagos date', String(checkinDay).slice(0, 10) === String(today).slice(0, 10), `${checkinDay} vs ${today}`);
    await accepts(db, 'XP events are idempotent per profile/source',
      `insert into xp_events(profile_id, source_type, source_id, points, idempotency_key)
       values ('${PROMOTER}','checkin','2026-12-24',5,'xp-1')`);
    await rejects(db, 'the same XP source cannot be awarded twice',
      `insert into xp_events(profile_id, source_type, source_id, points, idempotency_key)
       values ('${PROMOTER}','checkin','2026-12-24',5,'xp-2')`, 'duplicate key');
    await rejects(db, 'loyalty policy cannot be based on downline activity',
      `insert into loyalty_policy_versions(version, effective_from, own_activity_only) values ('v1', now(), false)`,
      'loyalty_policy_own_activity');
    await accepts(db, 'own-activity loyalty policy version can be stored',
      `insert into loyalty_policy_versions(version, effective_from, tiers, monthly_pool_minor, published_at)
       values ('v1', now(), '[{"tier":1,"min_xp":5000,"amount_minor":500000}]'::jsonb, 5000000, now())`);
    await accepts(db, 'own-activity loyalty assessment can be recorded',
      `insert into loyalty_assessments(profile_id, policy_version, period_key, own_activity_xp, computed_tier)
       values ('${PROMOTER}','v1','2026-12',4500,1)`);
    await rejects(db, 'one loyalty award per user/period',
      `insert into loyalty_awards(profile_id, policy_version, period_key, tier, amount_minor)
       values ('${PROMOTER}','v1','2026-12',1,50000),('${PROMOTER}','v1','2026-12',2,60000)`, 'duplicate key');

    // referral monthly cap of 20 qualified referrals
    const referrer = 'd0000000-0000-4000-8000-000000000001';
    await db.exec(`
      insert into auth.users(id, email) values ('${referrer}','referrer@test.local');
      insert into profiles(id, role, state, display_name, phone_e164, phone_verified_at)
      values ('${referrer}','promoter','active','Referrer','08031000099', now());
    `);
    const refs = [];
    for (let i = 0; i < 21; i++) {
      const id = randomUUID();
      refs.push(id);
      await db.query(`insert into auth.users(id, email) values ($1, $2)`, [id, `ref${i}@test.local`]);
      await db.query(`insert into profiles(id, role, state, display_name) values ($1,'promoter','active',$2)`, [id, `Referee ${i}`]);
      await db.query(`insert into referrals(id, referrer_id, referee_id) values ($1, $2, $3)`, [randomUUID(), referrer, id]);
    }
    // A qualification also records points; point awards remain owned by
    // the existing points ledger functions.
    await accepts(db, '20 qualified referrals in a month are accepted',
      `update referrals set qualified_at = now(), points_awarded = 1 where referrer_id='${referrer}' and referee_id = any(array['${refs.slice(0, 20).join("','")}']::uuid[])`);
    await rejects(db, 'the 21st qualified referral in the same month is refused',
      `update referrals set qualified_at = now(), points_awarded = 1 where referrer_id='${referrer}' and referee_id='${refs[20]}'`, 'monthly qualified referral cap');
    await rejects(db, 'self-referral remains impossible',
      `insert into referrals(referrer_id, referee_id) values ('${referrer}','${referrer}')`, 'referrals_no_self');

    // raffle draws
    const DRAW = 'd0000000-0000-4000-8000-000000000010';
    const SEED = 'promota-demo-seed-2026-12';
    const COMMIT = createHash('sha256').update(SEED).digest('hex');
    const TICKET_HASH = createHash('sha256').update('tickets').digest('hex');
    await db.exec(`insert into raffle_draws(id, title, status, prize_pool_minor) values ('${DRAW}','Free December Draw','draft',50000)`);
    await rejects(db, 'a draw cannot open before its prize pool is funded and reserved',
      `update raffle_draws set status='open', prize_reserve_minor=50000, commitment_hash='${COMMIT}', opens_at=now(), closes_at=now()+interval '1 day' where id='${DRAW}'`,
      'must be fully funded');
    await accepts(db, 'a draw is funded and reserved before opening',
      `update raffle_draws set status='funded', prize_reserve_minor=50000 where id='${DRAW}'`);
    await rejects(db, 'a draw cannot open without a seed commitment',
      `update raffle_draws set status='open' where id='${DRAW}'`, 'seed commitment');
    await accepts(db, 'a funded draw with a precommitted seed can open',
      `update raffle_draws set status='open', commitment_hash='${COMMIT}', opens_at=now(), closes_at=now()+interval '1 day' where id='${DRAW}'`);
    await rejects(db, 'paid raffle tickets are not a valid ticket source',
      `insert into raffle_ticket_grants(draw_id, profile_id, source_type, source_id, idempotency_key)
       values ('${DRAW}','${PROMOTER}','purchase','ngn-100','ticket-paid')`, 'check constraint');
    await db.exec(`
      insert into raffle_ticket_grants(draw_id, profile_id, source_type, source_id, idempotency_key)
      values ('${DRAW}','${PROMOTER}','verified_task','seed-1','ticket-seed-1');
    `);
    await rejects(db, 'the same ticket grant cannot be duplicated by source',
      `insert into raffle_ticket_grants(draw_id, profile_id, source_type, source_id, idempotency_key)
       values ('${DRAW}','${PROMOTER}','verified_task','seed-1','ticket-seed-1-again')`, 'duplicate key');
    await db.exec(`
      insert into raffle_ticket_grants(draw_id, profile_id, source_type, source_id, idempotency_key)
      select '${DRAW}','${PROMOTER}','verified_task','seed-'||g, 'ticket-seed-'||g from generate_series(2,50) g;
    `);
    await rejects(db, 'the 51st ticket for one user in one draw is refused',
      `insert into raffle_ticket_grants(draw_id, profile_id, source_type, source_id, idempotency_key)
       values ('${DRAW}','${PROMOTER}','daily_checkin','day-51','ticket-51')`, 'maximum 50 tickets');
    await rejects(db, 'a duplicate ticket idempotency key is refused',
      `insert into raffle_ticket_grants(draw_id, profile_id, source_type, source_id, idempotency_key)
       values ('${DRAW}','${OWNER}','daily_checkin','owner-day-1','ticket-seed-1')`, 'duplicate key');
    await accepts(db, 'a prize reserved within the funded draw pool is accepted',
      `insert into raffle_prizes(draw_id, rank, title, amount_minor) values ('${DRAW}', 1, 'First prize', 50000)`);
    await rejects(db, 'draw prize totals cannot exceed the funded pool',
      `insert into raffle_prizes(draw_id, rank, title, amount_minor) values ('${DRAW}', 2, 'Second prize', 1000)`,
      'exceeds funded pool');
    await accepts(db, 'closing the draw is allowed',
      `update raffle_draws set status='closed' where id='${DRAW}'`);
    await rejects(db, 'draw status cannot move backwards',
      `update raffle_draws set status='open' where id='${DRAW}'`, 'cannot move backwards');
    const TICKETS_JSON = JSON.stringify(Array.from({ length: 50 }, (_, i) => ({ ticket: i + 1, profile: PROMOTER })));
    await accepts(db, 'freezing tickets records the hash and moves draw to frozen',
      `insert into raffle_freezes(draw_id, tickets_hash, ticket_count, tickets)
       values ('${DRAW}','${TICKET_HASH}',50,'${TICKETS_JSON}'::jsonb)`);
    const frozen = (await db.query(`select status, frozen_tickets_hash, ticket_count from raffle_draws where id='${DRAW}'`)).rows[0];
    check('draw is frozen with hash and ticket count', frozen.status === 'frozen' && frozen.frozen_tickets_hash === TICKET_HASH && frozen.ticket_count === 50, JSON.stringify(frozen));
    await rejects(db, 'a revealed seed that does not match the commitment is refused',
      `update raffle_draws set status='drawn', revealed_seed='tampered-seed' where id='${DRAW}'`, 'does not match');
    await accepts(db, 'revealing the committed seed moves the draw to drawn',
      `update raffle_draws set status='drawn', revealed_seed='${SEED}' where id='${DRAW}'`);
    const TICKET_1 = await scalar(db, `select id from raffle_ticket_grants where draw_id='${DRAW}' and source_id='seed-1'`);
    await accepts(db, 'a winner tied to a real ticket grant can be recorded after draw',
      `insert into raffle_results(draw_id, rank, profile_id, ticket_grant_id) values ('${DRAW}', 1, '${PROMOTER}', '${TICKET_1}')`);
    await rejects(db, 'a result cannot name a profile that does not own the winning ticket',
      `insert into raffle_results(draw_id, rank, profile_id, ticket_grant_id) values ('${DRAW}', 2, '${OWNER}', '${TICKET_1}')`,
      'does not belong');
    const flags = await db.query(`select enabled from flags where key='promotional_draws_enabled'`);
    check('promotional draws feature flag is off pending legal review', flags.rows[0]?.enabled === false, JSON.stringify(flags.rows));
    const comm = await db.query(`select value from settings where key in
      ('ambassador.referral_commission_percent_junior','ambassador.referral_commission_percent_senior','ambassador.referral_commission_percent_executive')`);
    check('legacy downline commission settings are neutralised to zero', comm.rows.every(r => Number(r.value.v) === 0), JSON.stringify(comm.rows));
  }

  /* ---------------------------------------------------------- 7. messaging/AI/governance */
  {
    await rejects(db, 'assistant tool allow-list refuses financial/payment tools',
      `insert into agent_tool_runs(profile_id, tool_name) values ('${PROMOTER}','payout.create')`, 'agent_tool_runs_tool_name_check');
    await rejects(db, 'assistant tool allow-list refuses publishing tools',
      `insert into agent_tool_runs(profile_id, tool_name) values ('${PROMOTER}','publish_content')`, 'agent_tool_runs_tool_name_check');
    await accepts(db, 'an allow-listed drafting tool run can be recorded as proposed',
      `insert into agent_tool_runs(profile_id, tool_name, requires_approval) values ('${PROMOTER}','draft_content', true)`);
    await accepts(db, 'signed channel events are deduplicated by channel+event id',
      `insert into channel_events(channel, external_event_id, event_type, signature_verified, processing_status)
       values ('whatsapp','wamid.1','messages', true, 'processed')`);
    await rejects(db, 'duplicate WhatsApp delivery events are refused',
      `insert into channel_events(channel, external_event_id, event_type, signature_verified)
       values ('whatsapp','wamid.1','messages', true)`, 'duplicate key');
    await rejects(db, 'unsigned webhook events cannot be processed',
      `insert into channel_events(channel, external_event_id, event_type, signature_verified, processing_status)
       values ('telegram','update-1','message', false, 'processed')`, 'channel_events_processed_needs_signature');
    await rejects(db, 'a notification cannot be marked delivered without a provider message id',
      `insert into notification_outbox(profile_id, channel, template, dedupe_key, status)
       values ('${PROMOTER}','whatsapp','reward_paid','notif-1','delivered')`, 'notification_outbox_delivered_shape');
    await accepts(db, 'notification outbox deduplicates by key',
      `insert into notification_outbox(profile_id, channel, template, dedupe_key)
       values ('${PROMOTER}','whatsapp','reward_paid','notif-2')`);
    await rejects(db, 'the same notification dedupe key cannot be queued twice',
      `insert into notification_outbox(profile_id, channel, template, dedupe_key)
       values ('${PROMOTER}','whatsapp','reward_paid','notif-2')`, 'duplicate key');
    const creds = await db.query(`select count(*)::int as n from service_api_credentials_metadata where status='not_configured'`);
    check('provider credential metadata ships as not_configured', creds.rows[0].n >= 10, `count=${creds.rows[0].n}`);
  }
});

console.log(`\n  ${pass} PASS, ${fail} FAIL`);
if (fail > 0) process.exit(1);
