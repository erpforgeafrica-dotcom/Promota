/**
 * messaging.mjs — fail-closed messaging channel facade.
 *
 * Channels: WhatsApp Cloud API, Telegram Bot API, generic email and push
 * gateways, plus the existing SMS facade (`providers/sms.mjs`).
 *
 * Invariants:
 *   - A channel with missing configuration is NOT_CONFIGURED and no network
 *     request is attempted.
 *   - A 2xx acknowledgement is "submitted", never "delivered". Delivery is
 *     only ever recorded from an explicit provider status callback or an
 *     explicit delivered flag on the response.
 *   - Transport failure/timeout/5xx is `unknown`, never `failed`, so callers
 *     cannot blindly retry and double-send.
 *   - Webhook signature verification fails closed when no secret is set.
 *   - No secret is ever returned by status helpers.
 */
import { createHmac, timingSafeEqual } from 'node:crypto';
import * as sms from './sms.mjs';

const env = (name) => String(process.env[name] || '').trim();

const CHANNEL_REQUIREMENTS = {
  whatsapp: ['WHATSAPP_ACCESS_TOKEN', 'WHATSAPP_PHONE_NUMBER_ID', 'WHATSAPP_APP_SECRET'],
  telegram: ['TELEGRAM_BOT_TOKEN', 'TELEGRAM_WEBHOOK_SECRET'],
  email: ['EMAIL_API_URL', 'EMAIL_API_KEY', 'EMAIL_FROM'],
  push: ['PUSH_API_URL', 'PUSH_API_KEY'],
  sms: [],
};

export const CHANNELS = Object.freeze(Object.keys(CHANNEL_REQUIREMENTS));

function missingEnv(channel) {
  if (channel === 'sms') return sms.configured() ? [] : ['BULKSMS_API_TOKEN|TERMII_API_KEY'];
  const list = CHANNEL_REQUIREMENTS[channel] || [];
  return list.filter((name) => !env(name));
}

export function isConfigured(channel) {
  if (!CHANNEL_REQUIREMENTS[channel]) return false;
  if (channel === 'sms') return sms.configured();
  return missingEnv(channel).length === 0;
}

/** Public, secret-free readiness for every channel. */
export function channelStatus() {
  return CHANNELS.map((channel) => {
    const configured = isConfigured(channel);
    return {
      channel,
      configured,
      label: configured ? 'CONFIGURED' : 'NOT CONFIGURED',
      missing: configured ? [] : missingEnv(channel),
    };
  });
}

function safeEqualHex(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length || a.length === 0) return false;
  try {
    return timingSafeEqual(Buffer.from(a, 'utf8'), Buffer.from(b, 'utf8'));
  } catch { return false; }
}

function safeEqualText(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length === 0 || b.length === 0) return false;
  const ba = Buffer.from(a, 'utf8');
  const bb = Buffer.from(b, 'utf8');
  if (ba.length !== bb.length) return false;
  try { return timingSafeEqual(ba, bb); } catch { return false; }
}

function header(headers, name) {
  if (!headers) return '';
  const wanted = name.toLowerCase();
  for (const [k, v] of Object.entries(headers)) {
    if (k.toLowerCase() === wanted) return String(Array.isArray(v) ? v[0] : v);
  }
  return '';
}

/**
 * Verify an inbound webhook. Returns { ok, status, reason } and never touches
 * the network. `status` is 503 when the channel cannot verify at all,
 * 401 when the signature is missing/wrong, and 200 when accepted.
 */
export function verifyWebhook(channel, { headers = {}, rawBody = '' } = {}) {
  if (!CHANNEL_REQUIREMENTS[channel] || channel === 'sms') {
    return { ok: false, status: 404, reason: `unknown webhook channel: ${channel}` };
  }
  if (channel === 'whatsapp') {
    const secret = env('WHATSAPP_APP_SECRET');
    if (!secret) return { ok: false, status: 503, reason: 'WhatsApp app secret is NOT CONFIGURED (fail closed)' };
    const given = header(headers, 'x-hub-signature-256');
    const expected = `sha256=${createHmac('sha256', secret).update(String(rawBody)).digest('hex')}`;
    if (!given) return { ok: false, status: 401, reason: 'missing X-Hub-Signature-256' };
    return safeEqualHex(given.toLowerCase(), expected)
      ? { ok: true, status: 200, reason: 'signature verified' }
      : { ok: false, status: 401, reason: 'invalid webhook signature' };
  }
  if (channel === 'telegram') {
    const secret = env('TELEGRAM_WEBHOOK_SECRET');
    if (!secret) return { ok: false, status: 503, reason: 'Telegram webhook secret is NOT CONFIGURED (fail closed)' };
    const given = header(headers, 'x-telegram-bot-api-secret-token');
    if (!given) return { ok: false, status: 401, reason: 'missing X-Telegram-Bot-Api-Secret-Token' };
    return safeEqualText(given, secret)
      ? { ok: true, status: 200, reason: 'secret token verified' }
      : { ok: false, status: 401, reason: 'invalid secret token' };
  }
  if (channel === 'email') {
    const secret = env('EMAIL_WEBHOOK_SECRET');
    if (!secret) return { ok: false, status: 503, reason: 'email webhook secret is NOT CONFIGURED (fail closed)' };
    const given = header(headers, 'x-promota-signature');
    const expected = createHmac('sha256', secret).update(String(rawBody)).digest('hex');
    return safeEqualHex(given, expected)
      ? { ok: true, status: 200, reason: 'signature verified' }
      : { ok: false, status: 401, reason: 'invalid webhook signature' };
  }
  // push channel has no inbound webhook
  return { ok: false, status: 404, reason: 'push has no inbound webhook' };
}

function result(channel, state, extra = {}) {
  return { ok: state === 'delivered', channel, state, delivered: state === 'delivered', ...extra };
}

/**
 * Send one message on one channel. Never falls back to another channel and
 * never claims delivery from a bare 2xx.
 */
export async function sendMessage(channel, message = {}, deps = {}) {
  const missing = missingEnv(channel);
  if (!CHANNEL_REQUIREMENTS[channel]) {
    return result(channel, 'not_configured', { error: `unknown channel: ${channel}` });
  }
  if (missing.length) {
    return result(channel, 'not_configured', {
      error: `${channel} is NOT CONFIGURED (missing ${missing.join(', ')}); no request sent`,
      missing,
    });
  }
  const to = String(message.to || '').trim();
  const text = String(message.text || '').trim();
  const idempotencyKey = String(message.idempotencyKey || '').trim();
  if (!to || !text || !idempotencyKey) {
    return result(channel, 'failed', { definitive: true, error: 'to, text and idempotencyKey are required' });
  }
  const f = deps.fetchFn || globalThis.fetch;
  const timeout = deps.timeoutMs || 15000;

  if (channel === 'sms') {
    try {
      const sent = await sms.sendSms({ to, message: text, customerReference: idempotencyKey });
      if (!sent || sent.status === 'not_configured') {
        return result(channel, 'not_configured', { error: 'SMS provider is NOT CONFIGURED' });
      }
      if (Array.isArray(sent.skipped) && sent.skipped.length > 0) {
        return result(channel, 'failed', { definitive: true, error: 'SMS provider skipped the recipient' });
      }
      return result(channel, 'submitted', { providerRef: sent.messageId == null ? null : String(sent.messageId) });
    } catch (e) {
      return result(channel, 'unknown', { error: String(e.message || e).slice(0, 200) });
    }
  }

  let req;
  try {
    if (channel === 'whatsapp') {
      const version = env('WHATSAPP_GRAPH_VERSION') || 'v21.0';
      req = {
        url: `https://graph.facebook.com/${version}/${env('WHATSAPP_PHONE_NUMBER_ID')}/messages`,
        headers: { authorization: `Bearer ${env('WHATSAPP_ACCESS_TOKEN')}`, 'content-type': 'application/json' },
        body: JSON.stringify(message.template
          ? { messaging_product: 'whatsapp', to, type: 'template', template: message.template }
          : { messaging_product: 'whatsapp', to, type: 'text', text: { body: text } }),
      };
    } else if (channel === 'telegram') {
      req = {
        url: `https://api.telegram.org/bot${env('TELEGRAM_BOT_TOKEN')}/sendMessage`,
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ chat_id: message.to, text, disable_web_page_preview: true }),
      };
    } else if (channel === 'email') {
      req = {
        url: env('EMAIL_API_URL'),
        headers: { authorization: `Bearer ${env('EMAIL_API_KEY')}`, 'content-type': 'application/json' },
        body: JSON.stringify({ from: env('EMAIL_FROM'), to, subject: message.subject || 'Promota', text, idempotency_key: idempotencyKey }),
      };
    } else {
      req = {
        url: env('PUSH_API_URL'),
        headers: { authorization: `Bearer ${env('PUSH_API_KEY')}`, 'content-type': 'application/json' },
        body: JSON.stringify({ to, title: message.title || 'Promota', body: text, idempotency_key: idempotencyKey }),
      };
    }
  } catch (e) {
    return result(channel, 'failed', { definitive: true, error: String(e.message || e).slice(0, 200) });
  }

  let res;
  let payload = null;
  try {
    res = await f(req.url, {
      method: 'POST', headers: req.headers, body: req.body,
      signal: AbortSignal.timeout(timeout),
    });
    const raw = await res.text();
    try { payload = raw ? JSON.parse(raw) : null; } catch { payload = null; }
  } catch (e) {
    // Timeout/network: the provider may have accepted the message.
    return result(channel, 'unknown', { error: String(e.message || e).slice(0, 200), retryable: false, fallback: false });
  }

  if (res.status >= 500 || res.status === 429) {
    return result(channel, 'unknown', { httpStatus: res.status, error: payload?.message || `HTTP ${res.status}`, retryable: false, fallback: false });
  }
  if (!res.ok) {
    const definitive = res.status >= 400 && res.status < 500 && res.status !== 408;
    return result(channel, definitive ? 'failed' : 'unknown', {
      definitive, httpStatus: res.status,
      error: String(payload?.message || payload?.description || payload?.error || `HTTP ${res.status}`).slice(0, 200),
      fallback: false,
    });
  }

  const providerRef = channel === 'whatsapp'
    ? String(payload?.messages?.[0]?.id || '')
    : channel === 'telegram'
      ? String(payload?.result?.message_id || '')
      : String(payload?.id || payload?.message_id || '');
  const explicitDelivered = payload?.status === 'delivered' || payload?.delivered === true;
  if (explicitDelivered && providerRef) {
    return result(channel, 'delivered', { providerRef, httpStatus: res.status });
  }
  if (payload?.ok === false || payload?.success === false) {
    return result(channel, 'failed', { definitive: true, httpStatus: res.status, error: String(payload?.error || payload?.message || 'provider refused').slice(0, 200) });
  }
  return result(channel, 'submitted', {
    providerRef: providerRef || null,
    httpStatus: res.status,
    note: 'provider accepted the request; delivery is only confirmed by a verified status callback',
  });
}
