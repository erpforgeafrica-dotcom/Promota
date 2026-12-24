#!/usr/bin/env node
/**
 * managed-providers.test.mjs — offline proof for the fail-closed messaging,
 * reward and assistant providers. No network: fetch is injected everywhere a
 * configured provider would call out.
 */
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHmac } from 'node:crypto';
import * as messaging from './messaging.mjs';
import * as rewards from './rewardAdapters.mjs';
import * as assistant from './assistant.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
let pass = 0, fail = 0;
const check = (label, ok, detail) => {
  console.log(ok ? `  PASS  ${label}` : `  FAIL  ${label}${detail ? `\n          -> ${detail}` : ''}`);
  if (ok) pass++; else fail++;
};

const ENV_KEYS = [
  'WHATSAPP_ACCESS_TOKEN', 'WHATSAPP_PHONE_NUMBER_ID', 'WHATSAPP_APP_SECRET', 'WHATSAPP_VERIFY_TOKEN',
  'TELEGRAM_BOT_TOKEN', 'TELEGRAM_WEBHOOK_SECRET', 'EMAIL_API_URL', 'EMAIL_API_KEY', 'EMAIL_FROM',
  'EMAIL_WEBHOOK_SECRET', 'PUSH_API_URL', 'PUSH_API_KEY', 'SMS_PROVIDER', 'BULKSMS_API_TOKEN',
  'BULKSMS_API_KEY', 'TERMII_API_KEY',
  'FLUTTERWAVE_SECRET_KEY', 'FLUTTERWAVE_PAYOUT_URL', 'OPAY_API_KEY', 'OPAY_BASE_URL',
  'MONIEPOINT_API_KEY', 'MONIEPOINT_BASE_URL', 'MONNIFY_API_KEY', 'MONNIFY_BASE_URL',
  'MTN_API_KEY', 'MTN_BASE_URL', 'GLO_API_KEY', 'GLO_BASE_URL', 'AIRTEL_API_KEY', 'AIRTEL_BASE_URL',
  'AI_PROVIDER_URL', 'AI_API_KEY', 'AI_MODEL',
];
const saved = Object.fromEntries(ENV_KEYS.map((k) => [k, process.env[k]]));
const clearEnv = () => { for (const k of ENV_KEYS) delete process.env[k]; };
const withEnv = (pairs) => {
  clearEnv();
  for (const [k, v] of Object.entries(pairs)) process.env[k] = v;
};

const fakeResponse = (status, payload) => ({
  ok: status >= 200 && status < 300,
  status,
  text: async () => (typeof payload === 'string' ? payload : JSON.stringify(payload)),
});

/* --------------------------------------------------------------- messaging */
{
  clearEnv();
  const status = messaging.channelStatus();
  check('all messaging channels report NOT CONFIGURED with empty env',
    status.every((c) => c.configured === false && c.label === 'NOT CONFIGURED'), JSON.stringify(status));
  check('status exposes only env names, never values',
    !JSON.stringify(status).includes('Bearer'));

  let called = 0;
  const noFetch = async () => { called++; throw new Error('fetch must not be called'); };
  const absent = await messaging.sendMessage('whatsapp', { to: '+2348000000000', text: 'hi', idempotencyKey: 'k1' }, { fetchFn: noFetch });
  check('unconfigured WhatsApp refuses locally without fetch',
    absent.state === 'not_configured' && called === 0 && absent.delivered === false, JSON.stringify(absent));

  const smsAbsent = await messaging.sendMessage('sms', { to: '+2348000000000', text: 'hi', idempotencyKey: 'k2' }, { fetchFn: noFetch });
  check('unconfigured SMS refuses locally without fetch',
    smsAbsent.state === 'not_configured' && called === 0, JSON.stringify(smsAbsent));

  check('WhatsApp webhook fails closed with no app secret',
    messaging.verifyWebhook('whatsapp', { headers: {}, rawBody: '{}' }).status === 503);

  withEnv({ WHATSAPP_APP_SECRET: 'wa-secret', TELEGRAM_WEBHOOK_SECRET: 'tg-secret' });
  const body = '{"entry":[]}';
  const goodSig = `sha256=${createHmac('sha256', 'wa-secret').update(body).digest('hex')}`;
  check('WhatsApp webhook accepts a valid X-Hub-Signature-256',
    messaging.verifyWebhook('whatsapp', { headers: { 'X-Hub-Signature-256': goodSig }, rawBody: body }).ok === true);
  check('WhatsApp webhook rejects a missing signature',
    messaging.verifyWebhook('whatsapp', { headers: {}, rawBody: body }).status === 401);
  check('WhatsApp webhook rejects a tampered body',
    messaging.verifyWebhook('whatsapp', { headers: { 'X-Hub-Signature-256': goodSig }, rawBody: '{"entry":[1]}' }).status === 401);
  check('Telegram webhook accepts the configured secret token',
    messaging.verifyWebhook('telegram', { headers: { 'X-Telegram-Bot-Api-Secret-Token': 'tg-secret' }, rawBody: '{}' }).ok === true);
  check('Telegram webhook rejects a wrong secret token',
    messaging.verifyWebhook('telegram', { headers: { 'X-Telegram-Bot-Api-Secret-Token': 'nope' }, rawBody: '{}' }).status === 401);
  check('Telegram webhook fails closed when its secret is missing',
    (clearEnv(), messaging.verifyWebhook('telegram', { headers: { 'X-Telegram-Bot-Api-Secret-Token': 'x' }, rawBody: '{}' }).status) === 503);

  withEnv({
    WHATSAPP_ACCESS_TOKEN: 'wa-token', WHATSAPP_PHONE_NUMBER_ID: '1234', WHATSAPP_APP_SECRET: 'wa-secret',
  });
  const accepted = await messaging.sendMessage('whatsapp', { to: '+2348000000000', text: 'hi', idempotencyKey: 'k3' }, {
    fetchFn: async (url, opts) => {
      check('WhatsApp send posts to the configured phone number endpoint',
        url.endsWith('/1234/messages') && opts.headers.authorization === 'Bearer wa-token');
      return fakeResponse(200, { messages: [{ id: 'wamid.abc' }] });
    },
  });
  check('WhatsApp 2xx with message id is SUBMITTED, never delivered',
    accepted.state === 'submitted' && accepted.delivered === false && accepted.providerRef === 'wamid.abc', JSON.stringify(accepted));

  const delivered = await messaging.sendMessage('whatsapp', { to: '+2348000000000', text: 'hi', idempotencyKey: 'k4' }, {
    fetchFn: async () => fakeResponse(200, { status: 'delivered', messages: [{ id: 'wamid.def' }] }),
  });
  check('explicit provider delivered status is recorded as delivered',
    delivered.state === 'delivered' && delivered.delivered === true, JSON.stringify(delivered));

  const timeout = await messaging.sendMessage('whatsapp', { to: '+2348000000000', text: 'hi', idempotencyKey: 'k5' }, {
    fetchFn: async () => { throw new Error('socket timeout'); },
  });
  check('transport failure is UNKNOWN with no fallback',
    timeout.state === 'unknown' && timeout.fallback === false && timeout.delivered === false, JSON.stringify(timeout));

  const gatewayErr = await messaging.sendMessage('whatsapp', { to: '+2348000000000', text: 'hi', idempotencyKey: 'k6' }, {
    fetchFn: async () => fakeResponse(503, { message: 'down' }),
  });
  check('5xx is UNKNOWN, not failed', gatewayErr.state === 'unknown' && gatewayErr.retryable === false, JSON.stringify(gatewayErr));

  const refused = await messaging.sendMessage('whatsapp', { to: '+2348000000000', text: 'hi', idempotencyKey: 'k7' }, {
    fetchFn: async () => fakeResponse(400, { message: 'bad recipient' }),
  });
  check('4xx is a definitive FAILED', refused.state === 'failed' && refused.definitive === true, JSON.stringify(refused));

  withEnv({ TELEGRAM_BOT_TOKEN: 'tg-token', TELEGRAM_WEBHOOK_SECRET: 'tg-secret' });
  const tg = await messaging.sendMessage('telegram', { to: '123', text: 'hello', idempotencyKey: 'k8' }, {
    fetchFn: async () => fakeResponse(200, { ok: true, result: { message_id: 77 } }),
  });
  check('Telegram 2xx with message_id is submitted', tg.state === 'submitted' && tg.providerRef === '77', JSON.stringify(tg));

  withEnv({ EMAIL_API_URL: 'https://mail.invalid/send', EMAIL_API_KEY: 'mail-key', EMAIL_FROM: 'no-reply@promota.example' });
  const mail = await messaging.sendMessage('email', { to: 'a@b.example', text: 'hi', idempotencyKey: 'k9' }, {
    fetchFn: async () => fakeResponse(200, { id: 'mail-1' }),
  });
  check('email 2xx with id is submitted', mail.state === 'submitted' && mail.providerRef === 'mail-1', JSON.stringify(mail));
}

/* --------------------------------------------------------- reward adapters */
{
  clearEnv();
  const status = rewards.providerStatus();
  check('every reward provider reports NOT CONFIGURED with empty env',
    status.every((p) => p.configured === false && p.label === 'NOT CONFIGURED'), JSON.stringify(status));
  check('no configured provider is selected when env is empty',
    rewards.selectProvider('cash') === null && rewards.configuredProvidersFor('cash').length === 0);

  let called = 0;
  const noFetch = async () => { called++; throw new Error('fetch must not be called'); };
  const absent = await rewards.fulfil({
    provider: 'opay', method: 'cash', reference: 'r1', amountMinor: 50000, currency: 'NGN',
    destination: '0123456789', idempotencyKey: 'ik1',
  }, { fetchFn: noFetch });
  check('unconfigured Opay fails closed without an attempt or fetch',
    absent.state === 'not_configured' && absent.attemptCreated === false && called === 0, JSON.stringify(absent));

  check('only FAILED/READY/RESERVED/AWAITING_METHOD may create a new attempt',
    rewards.canCreateAttempt('FAILED') && rewards.canCreateAttempt('RESERVED') && rewards.canCreateAttempt('AWAITING_METHOD')
    && !rewards.canCreateAttempt('UNKNOWN') && !rewards.canCreateAttempt('PROCESSING')
    && !rewards.canCreateAttempt('REQUIRES_REVIEW') && !rewards.canCreateAttempt('SETTLED'));
  check('only FAILED is a retryable outcome',
    rewards.isRetryableOutcome('FAILED') && !rewards.isRetryableOutcome('UNKNOWN')
    && !rewards.isRetryableOutcome('PROCESSING') && !rewards.isRetryableOutcome('SETTLED'));

  withEnv({ OPAY_API_KEY: 'opay-key', OPAY_BASE_URL: 'https://opay.invalid' });
  check('configured Opay is selected for cash', rewards.selectProvider('cash') === 'opay');
  check('no airtime provider is selected when only Opay is configured', rewards.selectProvider('airtime') === null);

  const base = {
    provider: 'opay', method: 'cash', reference: 'r2', amountMinor: 50000, currency: 'NGN',
    destination: '0123456789', idempotencyKey: 'ik2',
  };
  const settled = await rewards.fulfil(base, {
    fetchFn: async (url, opts) => {
      check('Opay request targets /payouts with bearer key and idempotency key',
        url === 'https://opay.invalid/payouts' && opts.headers.authorization === 'Bearer opay-key'
        && opts.headers['idempotency-key'] === 'ik2');
      return fakeResponse(200, { status: 'success', reference: 'op-ref-1' });
    },
  });
  check('explicit provider success with reference settles',
    settled.state === 'settled' && settled.providerRef === 'op-ref-1' && settled.fallbackAllowed === false, JSON.stringify(settled));

  const noRef = await rewards.fulfil(base, { fetchFn: async () => fakeResponse(200, { status: 'success' }) });
  check('success without provider reference is UNKNOWN, not settled', noRef.state === 'unknown' && noRef.settled === false, JSON.stringify(noRef));

  const bare = await rewards.fulfil(base, { fetchFn: async () => fakeResponse(200, {}) });
  check('bare 2xx is UNKNOWN, not success', bare.state === 'unknown', JSON.stringify(bare));

  const processing = await rewards.fulfil(base, { fetchFn: async () => fakeResponse(200, { status: 'processing', reference: 'op-ref-2' }) });
  check('provider processing stays PROCESSING with no fallback', processing.state === 'processing' && processing.fallbackAllowed === false, JSON.stringify(processing));

  const declined = await rewards.fulfil(base, { fetchFn: async () => fakeResponse(422, { message: 'insufficient funds' }) });
  check('422 is a definitive FAILED', declined.state === 'failed' && declined.definitive === true, JSON.stringify(declined));

  const down = await rewards.fulfil(base, { fetchFn: async () => fakeResponse(500, { message: 'boom' }) });
  check('5xx is UNKNOWN', down.state === 'unknown' && down.attemptCreated === true, JSON.stringify(down));

  const netErr = await rewards.fulfil(base, { fetchFn: async () => { throw new Error('ETIMEDOUT'); } });
  check('network timeout is UNKNOWN and never switched provider', netErr.state === 'unknown' && netErr.provider === 'opay', JSON.stringify(netErr));

  const wrongMethod = await rewards.fulfil({ ...base, method: 'data', provider: 'opay' }, { fetchFn: noFetch });
  check('provider/method mismatch is refused before fetch', wrongMethod.state === 'failed' && wrongMethod.attemptCreated === false, JSON.stringify(wrongMethod));

  const badAmount = await rewards.fulfil({ ...base, amountMinor: -1 }, { fetchFn: noFetch });
  check('non-positive amount is refused before fetch', badAmount.state === 'failed' && badAmount.attemptCreated === false, JSON.stringify(badAmount));

  withEnv({ MTN_API_KEY: 'mtn-key', MTN_BASE_URL: 'https://mtn.invalid' });
  const airtime = await rewards.fulfil({
    provider: 'mtn', method: 'airtime', reference: 'r3', amountMinor: 20000,
    currency: 'NGN', destination: '08030000000', network: 'MTN', idempotencyKey: 'ik3',
  }, { fetchFn: async (url) => { check('airtime posts to /rewards', url === 'https://mtn.invalid/rewards'); return fakeResponse(200, { status: 'completed', id: 'mtn-1' }); } });
  check('configured MTN settles airtime with provider reference', airtime.state === 'settled' && airtime.providerRef === 'mtn-1', JSON.stringify(airtime));
}

/* --------------------------------------------------------------- assistant */
{
  clearEnv();
  const sql = readFileSync(join(ROOT, 'db/migrations/0027_messaging_ai_support_governance.sql'), 'utf8');
  const m = /tool_name text not null check \(tool_name in \(([\s\S]*?)\)\)/.exec(sql);
  const dbTools = m ? [...m[1].matchAll(/'([a-z_]+)'/g)].map((x) => x[1]).sort() : [];
  check('assistant allow-list mirrors the database check constraint',
    dbTools.length === assistant.ALLOWED_TOOLS.length
    && dbTools.every((t, i) => t === [...assistant.ALLOWED_TOOLS].sort()[i]),
    `db=${dbTools.join(',')} js=${[...assistant.ALLOWED_TOOLS].join(',')}`);

  const st = assistant.status();
  check('assistant provider reports NOT CONFIGURED with empty env',
    st.provider.configured === false && st.provider.label === 'NOT CONFIGURED');
  check('status lists allowed tools and approval-required tools',
    st.allowedTools.includes('draft_content') && st.approvalRequiredTools.includes('create_media_job'));

  let called = 0;
  const noFetch = async () => { called++; throw new Error('fetch must not be called'); };

  for (const forbidden of ['payout.create', 'publish_content', 'assign_role', 'select_winner', 'refund_payment', 'anything_else']) {
    const p = assistant.proposeToolRun({ toolName: forbidden, requestedBy: 'user-1' });
    check(`forbidden tool "${forbidden}" is denied before any call`, p.status === 'denied' && p.providerCalled === false, JSON.stringify(p));
  }
  const secretArgs = assistant.proposeToolRun({ toolName: 'draft_content', requestedBy: 'user-1', arguments: { api_key: 'leak' } });
  check('arguments containing credential-shaped keys are denied', secretArgs.status === 'denied');

  const draft = assistant.proposeToolRun({ toolName: 'draft_content', requestedBy: 'user-1', arguments: { brief: 'launch' } });
  check('allow-listed drafting tool is proposed without approval', draft.status === 'proposed' && draft.requiresApproval === false, JSON.stringify(draft));
  const media = assistant.proposeToolRun({ toolName: 'create_media_job', requestedBy: 'user-1', arguments: { kind: 'caption' } });
  check('side-effectful media tool awaits second-person approval', media.status === 'awaiting_approval' && media.requiresApproval === true, JSON.stringify(media));

  const selfApproved = assistant.approveProposal(media, 'user-1');
  check('requester cannot approve their own proposal', Boolean(selfApproved.error) && selfApproved.status !== 'approved', JSON.stringify(selfApproved));
  const approved = assistant.approveProposal(media, 'reviewer-2');
  check('a different reviewer can approve the proposal', approved.status === 'approved' && approved.approverId === 'reviewer-2', JSON.stringify(approved));

  const blockedDraft = await assistant.executeToolRun(draft, { fetchFn: noFetch });
  check('allowed tool still fails closed NOT_CONFIGURED without provider env',
    blockedDraft.status === 'not_configured' && blockedDraft.executed === false && blockedDraft.providerCalled === false && called === 0, JSON.stringify(blockedDraft));

  const unapproved = await assistant.executeToolRun(media, { fetchFn: noFetch });
  check('approval-required tool refuses before approval', unapproved.status === 'awaiting_approval' && unapproved.executed === false && called === 0, JSON.stringify(unapproved));

  const approvedNoProvider = await assistant.executeToolRun(approved, { fetchFn: noFetch });
  check('approved tool still fails closed without provider configuration',
    approvedNoProvider.status === 'not_configured' && approvedNoProvider.executed === false && called === 0, JSON.stringify(approvedNoProvider));

  withEnv({ AI_PROVIDER_URL: 'https://ai.invalid/run', AI_API_KEY: 'ai-key', AI_MODEL: 'demo-model' });
  const okRun = await assistant.executeToolRun(approved, {
    fetchFn: async (url, opts) => {
      const sent = JSON.parse(opts.body);
      check('assistant request carries approved tool, model and approver',
        url === 'https://ai.invalid/run' && sent.tool === 'create_media_job' && sent.approved_by === 'reviewer-2' && sent.model === 'demo-model');
      return fakeResponse(200, { output: { job: 'queued' }, usage: { units: 3 } });
    },
  });
  check('configured provider returning result executes the tool', okRun.ok === true && okRun.executed === true, JSON.stringify(okRun));

  const bareOk = await assistant.executeToolRun(draft, { fetchFn: async () => fakeResponse(200, {}) });
  check('bare 2xx without output is UNKNOWN, not executed', bareOk.ok === false && bareOk.status === 'unknown' && bareOk.executed === false, JSON.stringify(bareOk));

  const swapped = await assistant.executeToolRun(draft, { fetchFn: async () => fakeResponse(200, { tool: 'payout.create', output: 'x' }) });
  check('provider attempting a different tool than approved is denied', swapped.status === 'denied' && swapped.executed === false, JSON.stringify(swapped));
}

// Restore env so other suites/runners in the same process are unaffected.
for (const k of ENV_KEYS) {
  if (saved[k] === undefined) delete process.env[k];
  else process.env[k] = saved[k];
}

console.log(`\n  ${pass} PASS, ${fail} FAIL`);
if (fail > 0) process.exit(1);
